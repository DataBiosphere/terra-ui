import { formatDate } from '@terra-ui-packages/core-utils';
import _ from 'lodash/fp';
import { Fragment, useEffect, useState } from 'react';
import { b, div, fieldset, h, label, legend, p, span, strong } from 'react-hyperscript-helpers';
import { AboutPersistentDiskView } from 'src/analysis/modals/ComputeModal/AboutPersistentDiskView';
import { GcpComputeImageSection } from 'src/analysis/modals/ComputeModal/GcpComputeModal/GcpComputeImageSection';
import { GcpPersistentDiskSection } from 'src/analysis/modals/ComputeModal/GcpComputeModal/GcpPersistentDiskSection';
import { DeleteDiskChoices } from 'src/analysis/modals/DeleteDiskChoices';
import { DeleteEnvironment } from 'src/analysis/modals/DeleteEnvironment';
import {
  buildDesiredEnvironmentConfig,
  buildExistingEnvironmentConfig,
  isDataproc,
  isDataprocCluster,
  isGce,
  runtimeTypes,
  shouldUsePersistentDisk,
} from 'src/analysis/modals/modal-utils';
import { WarningTitle } from 'src/analysis/modals/WarningTitle';
import { SaveFilesHelp, SaveFilesHelpRStudio } from 'src/analysis/runtime-common-text';
import { getPersistentDiskCostMonthly, runtimeConfigBaseCost, runtimeConfigCost } from 'src/analysis/utils/cost-utils';
import {
  defaultDataprocMasterDiskSize,
  defaultDataprocWorkerDiskSize,
  defaultGceBootDiskSize,
  defaultGcePersistentDiskSize,
  defaultPersistentDiskType,
  generatePersistentDiskName,
} from 'src/analysis/utils/disk-utils';
import { cloudServices, isMachineTypeSmaller, machineTypes } from 'src/analysis/utils/gce-machines';
import {
  defaultAutopauseThreshold,
  defaultComputeRegion,
  defaultComputeZone,
  defaultDataprocMachineType,
  defaultGpuType,
  defaultLocation,
  defaultNumDataprocPreemptibleWorkers,
  defaultNumDataprocWorkers,
  defaultNumGpus,
  displayNameForGpuType,
  findMachineType,
  generateRuntimeName,
  getAutopauseThreshold,
  getDefaultMachineType,
  getImageUrlFromRuntime,
  getIsRuntimeBusy,
  getValidGpuOptions,
  getValidGpuTypesForZone,
  isAutopauseEnabled,
} from 'src/analysis/utils/runtime-utils';
import { getToolLabelFromCloudEnv, runtimeToolLabels, terraMaintainedRStudioImageIds } from 'src/analysis/utils/tool-utils';
import { ClipboardButton } from 'src/components/ClipboardButton';
import { ButtonOutline, ButtonPrimary, IdContainer, LabeledCheckbox, Link, Select, spinnerOverlay } from 'src/components/common';
import { icon } from 'src/components/icons';
import { ImageDepViewer } from 'src/components/ImageDepViewer';
import { InfoBox } from 'src/components/InfoBox';
import { NumberInput, TextInput, ValidatedInput } from 'src/components/input';
import { withModalDrawer } from 'src/components/ModalDrawer';
import { getAvailableComputeRegions, getLocationType, getRegionInfo, isLocationMultiRegion, isUSLocation } from 'src/components/region-common';
import TitleBar from 'src/components/TitleBar';
import { leoDiskProvider, pdTypeFromDiskType } from 'src/libs/ajax/leonardo/providers/LeoDiskProvider';
import { Runtimes } from 'src/libs/ajax/leonardo/Runtimes';
import { Metrics } from 'src/libs/ajax/Metrics';
import colors from 'src/libs/colors';
import { getConfig } from 'src/libs/config';
import { withErrorReporting, withErrorReportingInModal } from 'src/libs/error';
import Events, { extractWorkspaceDetails } from 'src/libs/events';
import { betaVersionTag } from 'src/libs/logos';
import * as Nav from 'src/libs/nav';
import * as Style from 'src/libs/style';
import * as Utils from 'src/libs/utils';
import { canEditWorkspace, cloudProviderTypes, getCloudProviderFromWorkspace } from 'src/workspaces/utils';
import validate from 'validate.js';

import { computeStyles } from '../../modalStyles';

// Change to true to enable a debugging panel (intended for dev mode only)
const showDebugPanel = false;
const titleId = 'cloud-compute-modal-title';

const terraDockerBaseGithubUrl = 'https://github.com/databiosphere/terra-docker';
const terraBaseImages = `${terraDockerBaseGithubUrl}#terra-base-images`;
const anVILRStudioImage = 'https://github.com/anvilproject/anvil-docker/tree/master/anvil-rstudio-bioconductor';
const safeImageDocumentation = 'https://support.terra.bio/hc/en-us/articles/360034669811';

// Distilled from https://github.com/docker/distribution/blob/95daa793b83a21656fe6c13e6d5cf1c3999108c7/reference/regexp.go
const imageValidationRegexp = /^[A-Za-z0-9][\w./-]+(:\w[\w.-]*)?(?:@[\w+.-]+:[A-Fa-f0-9]{32,})?$/;

// Enums -- start
/** Dataproc can consist of one of the two architectures below:
 * 1. One main node only (sometimes referred to as 'Spark master node')
 * 2. A cluster with a main node AND two or more worker nodes (sometimes referred to as 'Spark cluster')
 * If you modify this object, make sure to update the helpers below it too as applicable.
 */

const sparkInterfaces = {
  yarn: {
    label: 'yarn',
    displayName: 'YARN Resource Manager',
    synopsis:
      'YARN Resource Manager provides information about cluster status and metrics as well as information about the scheduler, nodes, and applications on the cluster.',
  },
  appHistory: {
    label: 'apphistory',
    displayName: 'YARN Application Timeline',
    synopsis: 'YARN Application Timeline provides information about current and historic applications executed on the cluster.',
  },
  sparkHistory: {
    label: 'sparkhistory',
    displayName: 'Spark History Server',
    synopsis: 'Spark History Server provides information about completed Spark applications on the cluster.',
  },
  jobHistory: {
    label: 'jobhistory',
    displayName: 'MapReduce History Server',
    synopsis: 'MapReduce History Server displays information about completed MapReduce applications on a cluster.',
  },
};
// Enums -- end

// Auxiliary components -- begin
const WorkerSelector = ({ value, machineTypeOptions, onChange }) => {
  const { cpu: currentCpu, memory: currentMemory } = findMachineType(value);
  return h(Fragment, [
    h(IdContainer, [
      (id) =>
        h(Fragment, [
          label({ htmlFor: id, style: computeStyles.label }, ['CPUs']),
          div([
            h(Select, {
              id,
              menuPlacement: 'auto',
              isSearchable: false,
              value: currentCpu,
              onChange: (option) => onChange(_.find({ cpu: option.value }, machineTypeOptions)?.name || value),
              options: _.flow(_.map('cpu'), _.union([currentCpu]), _.sortBy(_.identity))(machineTypeOptions),
            }),
          ]),
        ]),
    ]),
    h(IdContainer, [
      (id) =>
        h(Fragment, [
          label({ htmlFor: id, style: computeStyles.label }, ['Memory (GB)']),
          div([
            h(Select, {
              id,
              menuPlacement: 'auto',
              isSearchable: false,
              value: currentMemory,
              onChange: (option) =>
                onChange(
                  _.find(
                    {
                      cpu: currentCpu,
                      memory: option.value,
                    },
                    machineTypeOptions
                  )?.name || value
                ),
              options: _.flow(_.filter({ cpu: currentCpu }), _.map('memory'), _.union([currentMemory]), _.sortBy(_.identity))(machineTypeOptions),
            }),
          ]),
        ]),
    ]),
  ]);
};

const DataprocDiskSelector = ({ value, onChange }) => {
  return h(IdContainer, [
    (id) =>
      h(Fragment, [
        label({ htmlFor: id, style: computeStyles.label }, ['Disk size (GB)']),
        h(NumberInput, {
          id,
          style: { minWidth: '6rem' },
          min: 150, // less than this size causes failures in cluster creation
          max: 64000,
          isClearable: false,
          onlyInteger: true,
          value,
          onChange,
        }),
      ]),
  ]);
};

const SparkInterface = ({ sparkInterface, namespace, name, onDismiss }) => {
  const { label, displayName, synopsis } = sparkInterface;

  return div(
    {
      style: {
        ...computeStyles.whiteBoxContainer,
        marginBottom: '1rem',
        backgroundColor: colors.accent(0.1),
        boxShadow: Style.standardShadow,
      },
    },
    [
      div({ style: { flex: '1', lineHeight: '1.5rem', minWidth: 0, display: 'flex' } }, [
        div([
          div({ style: { ...computeStyles.headerText, marginTop: '0.5rem' } }, [displayName]),
          p([synopsis]),
          div({ style: { display: 'flex', marginTop: '1rem' } }, [
            h(
              ButtonOutline,
              {
                href: Nav.getLink('workspace-spark-interface-launch', {
                  namespace,
                  name,
                  application: 'spark',
                  sparkInterface: label,
                }),
                style: { marginRight: 'auto' },
                onClick: onDismiss,
                ...Utils.newTabLinkProps,
              },
              ['Open', icon('pop-out', { size: 12, style: { marginLeft: '0.5rem' } })]
            ),
          ]),
        ]),
      ]),
    ]
  );
};
// Auxiliary components -- end

// Auxiliary functions -- end

export const GcpComputeModalBase = ({
  onDismiss,
  onError,
  onSuccess,
  currentRuntime,
  currentDisk,
  isLoadingCloudEnvironments,
  tool,
  workspace,
  location,
  shouldHideCloseButton = true,
}) => {
  // State -- begin
  const [showDebugger, setShowDebugger] = useState(false);
  const [_loading, setLoading] = useState(false);
  const loading = _loading || isLoadingCloudEnvironments;
  const [currentRuntimeDetails, setCurrentRuntimeDetails] = useState(currentRuntime);
  const [currentPersistentDiskDetails, setCurrentPersistentDiskDetails] = useState(currentDisk);
  const [viewMode, setViewMode] = useState(undefined);
  const [deleteDiskSelected, setDeleteDiskSelected] = useState(false);
  const [upgradeDiskSelected, setUpgradeDiskSelected] = useState(false);
  const [selectedImage, setSelectedImage] = useState(undefined);
  const [isCustomSelectedImage, setIsCustomSelectedImage] = useState(false);
  const [customImageUrl, setCustomImageUrl] = useState('');
  const [timeoutInMinutes, setTimeoutInMinutes] = useState(null);
  const [jupyterUserScriptUri, setJupyterUserScriptUri] = useState('');
  const [runtimeType, setRuntimeType] = useState(runtimeTypes.gceVm);
  const [computeConfig, setComputeConfig] = useState({
    bootDiskSize: defaultGceBootDiskSize,
    diskSize: defaultGcePersistentDiskSize,
    diskType: defaultPersistentDiskType.value,
    // The false here is valid because the modal never opens to dataproc as the default
    masterMachineType: getDefaultMachineType(false, tool),
    masterDiskSize: defaultDataprocMasterDiskSize,
    numberOfWorkers: defaultNumDataprocWorkers,
    numberOfPreemptibleWorkers: defaultNumDataprocPreemptibleWorkers,
    workerMachineType: defaultDataprocMachineType,
    workerDiskSize: defaultDataprocWorkerDiskSize,
    componentGatewayEnabled: true, // We enable web interfaces (aka Spark console) for all new Dataproc clusters.
    gpuEnabled: false,
    hasGpu: false,
    gpuType: defaultGpuType,
    numGpus: defaultNumGpus,
    autopauseThreshold: defaultAutopauseThreshold,
    computeRegion: defaultComputeRegion,
    computeZone: defaultComputeZone,
  });
  // State -- end

  const cloudPlatform = getCloudProviderFromWorkspace(workspace);
  const isPersistentDisk = shouldUsePersistentDisk(runtimeType, currentRuntimeDetails, upgradeDiskSelected);

  // The memory sizes below are the minimum required to launch Terra-supported GCP runtimes, based on experimentation.
  const minRequiredMemory = isDataproc(runtimeType) ? 7.5 : 3.75; // in GB
  const validMachineTypes = _.filter(({ memory }) => memory >= minRequiredMemory, machineTypes);
  const mainMachineType =
    _.find({ name: computeConfig.masterMachineType }, validMachineTypes)?.name || getDefaultMachineType(isDataproc(runtimeType), tool);
  const machineTypeConstraints = {
    inclusion: {
      within: _.map('name', validMachineTypes),
      message: 'is not supported',
    },
  };

  const isRuntimeRunning = currentRuntimeDetails?.status === 'Running';
  const shouldDisplaySparkConsoleLink = isDataproc(runtimeType) && currentRuntimeDetails?.runtimeConfig?.componentGatewayEnabled;
  const canManageSparkConsole = shouldDisplaySparkConsoleLink && isRuntimeRunning;

  const canUpdateNumberOfWorkers = !currentRuntimeDetails || isRuntimeRunning;

  const errors = validate(
    { mainMachineType, workerMachineType: computeConfig.workerMachineType, customImageUrl },
    {
      masterMachineType: machineTypeConstraints,
      workerMachineType: machineTypeConstraints,
      customImageUrl: isCustomSelectedImage ? { format: { pattern: imageValidationRegexp } } : {},
    },
    {
      prettify: (v) =>
        ({
          customImageUrl: 'Container image',
          masterMachineType: 'Main CPU/memory',
          workerMachineType: 'Worker CPU/memory',
        }[v] || validate.prettify(v)),
    }
  );

  // Helper functions -- begin
  const applyChanges = _.flow(
    Utils.withBusyState(setLoading),
    withErrorReportingInModal('Error modifying cloud environment', onError)
  )(async () => {
    const { runtime: existingRuntime, persistentDisk: existingPersistentDisk } = getExistingEnvironmentConfig();
    const { runtime: desiredRuntime, persistentDisk: desiredPersistentDisk } = getDesiredEnvironmentConfig();

    // Whether applyChanges will send a PATCH request to the disk. Will only happen if runtime is updated or created.
    const shouldUpdatePersistentDisk = canUpdatePersistentDisk() && !_.isEqual(desiredPersistentDisk, existingPersistentDisk);

    // Whether applyChanges will send a DELETE request to the disk. Can happen alone or be followed by a runtime create.
    const shouldDeletePersistentDisk = !canUpdatePersistentDisk() && !!existingPersistentDisk;

    // Whether applyChanges will send a PATCH request to the runtime.
    const shouldUpdateRuntime = canUpdateRuntime();

    // Whether applyChanges will send a DELETE request to the runtime. Can happen alone or be followed by a runtime create.
    const shouldDeleteRuntime = !shouldUpdateRuntime && !!existingRuntime;

    // Whether applyChanges will send a POST request to the runtime.
    const shouldCreateRuntime = !shouldUpdateRuntime && !!desiredRuntime;

    const { namespace, name, bucketName, googleProject } = getWorkspaceObject();
    const terraDeploymentEnv = getConfig().terraDeploymentEnv;

    const customEnvVars = {
      WORKSPACE_NAME: name,
      WORKSPACE_NAMESPACE: namespace,
      WORKSPACE_BUCKET: `gs://${bucketName}`,
      GOOGLE_PROJECT: googleProject,
      CUSTOM_IMAGE: isCustomSelectedImage.toString(),
      DRS_RESOLVER_ENDPOINT: 'api/v4/drs/resolve',
      ...(!!terraDeploymentEnv && { TERRA_DEPLOYMENT_ENV: terraDeploymentEnv }),
    };

    sendCloudEnvironmentMetrics();

    if (shouldDeleteRuntime) {
      await Runtimes()
        .runtime(googleProject, currentRuntimeDetails.runtimeName)
        .delete(hasAttachedDisk() && shouldDeletePersistentDisk);
    }
    if (shouldDeletePersistentDisk && !hasAttachedDisk()) {
      await leoDiskProvider.delete(currentPersistentDiskDetails);
    }

    if (shouldUpdateRuntime || shouldCreateRuntime) {
      const runtimeConfig = desiredRuntime && {
        cloudService: desiredRuntime.cloudService,
        ...(desiredRuntime.cloudService === cloudServices.GCE
          ? {
              zone: desiredRuntime.zone.toLowerCase(),
              machineType: desiredRuntime.machineType || getDefaultMachineType(false, desiredRuntime.tool),
              ...(computeConfig.gpuEnabled && {
                gpuConfig: {
                  gpuType: computeConfig.gpuType,
                  numOfGpus: computeConfig.numGpus,
                },
              }),
            }
          : {
              region: desiredRuntime.region.toLowerCase(),
              masterMachineType: desiredRuntime.masterMachineType || defaultDataprocMachineType,
              masterDiskSize: desiredRuntime.masterDiskSize,
              numberOfWorkers: desiredRuntime.numberOfWorkers,
              componentGatewayEnabled: desiredRuntime.componentGatewayEnabled,
              ...(desiredRuntime.numberOfWorkers && {
                numberOfPreemptibleWorkers: desiredRuntime.numberOfPreemptibleWorkers,
                workerMachineType: desiredRuntime.workerMachineType,
                workerDiskSize: desiredRuntime.workerDiskSize,
              }),
            }),
      };

      if (shouldUpdateRuntime) {
        const updateRuntimeConfig = _.merge(shouldUpdatePersistentDisk ? { diskSize: desiredPersistentDisk.size } : {}, runtimeConfig);

        await Runtimes().runtime(googleProject, currentRuntimeDetails.runtimeName).update({
          runtimeConfig: updateRuntimeConfig,
          autopauseThreshold: computeConfig.autopauseThreshold,
        });
      }
      if (shouldCreateRuntime) {
        const diskConfig = Utils.cond(
          [desiredRuntime.cloudService === cloudServices.DATAPROC, () => ({})],
          [
            existingPersistentDisk && (!shouldDeletePersistentDisk || shouldUpdatePersistentDisk),
            () => ({ persistentDisk: { name: currentPersistentDiskDetails.name } }),
          ],
          [
            Utils.DEFAULT,
            () => ({
              persistentDisk: {
                name: generatePersistentDiskName(),
                size: desiredPersistentDisk.size,
                diskType: desiredPersistentDisk.diskType,
                labels: { saturnWorkspaceNamespace: namespace, saturnWorkspaceName: name },
              },
            }),
          ]
        );

        if (shouldUpdatePersistentDisk) {
          await leoDiskProvider.update(currentPersistentDiskDetails, desiredPersistentDisk.size);
        }

        const createRuntimeConfig = { ...runtimeConfig, ...diskConfig };
        await Runtimes()
          .runtime(googleProject, generateRuntimeName())
          .create({
            runtimeConfig: createRuntimeConfig,
            autopauseThreshold: computeConfig.autopauseThreshold,
            toolDockerImage: desiredRuntime.toolDockerImage,
            timeoutInMinutes: !selectedImage?.isTerraSupported ? timeoutInMinutes : null,
            labels: {
              saturnWorkspaceNamespace: namespace,
              saturnWorkspaceName: name,
            },
            customEnvironmentVariables: customEnvVars,
            ...(desiredRuntime.jupyterUserScriptUri ? { jupyterUserScriptUri: desiredRuntime.jupyterUserScriptUri } : {}),
          });
      }
    }

    onSuccess();
  });

  const getMainMachineTypeByNumCpus = (numCpus) => _.find({ cpu: numCpus }, validMachineTypes)?.name || mainMachineType;

  const getMainMachineTypeByMemory = (numCpus, memory) =>
    _.find(
      {
        cpu: numCpus,
        memory,
      },
      validMachineTypes
    )?.name || mainMachineType;

  const getValidCpuGpuConfig = (machineType) => {
    const { cpu: currentNumCpus, memory: currentMemory } = findMachineType(machineType);
    const validGpuOptions = getValidGpuOptions(currentNumCpus, currentMemory, computeConfig.computeZone);
    const validGpuNames = _.flow(_.map('name'), _.uniq, _.sortBy('price'))(validGpuOptions);
    const validGpuName = _.includes(displayNameForGpuType(computeConfig.gpuType), validGpuNames)
      ? displayNameForGpuType(computeConfig.gpuType)
      : _.head(validGpuNames);
    const validGpuType = _.find({ name: validGpuName }, validGpuOptions)?.type;
    const validNumGpusOptions = _.flow(_.filter({ name: validGpuName }), _.map('numGpus'))(validGpuOptions);
    const validNumGpus = _.includes(computeConfig.numGpus, validNumGpusOptions) ? computeConfig.numGpus : _.head(validNumGpusOptions);

    return {
      currentNumCpus,
      currentMemory,
      validGpuName,
      validGpuNames,
      validGpuType,
      validGpuOptions,
      validNumGpus,
      validNumGpusOptions,
    };
  };

  /**
   * Whether the selection state entails an update action on the runtime.
   * Checks the runtime, and the persistent disk for changes which entail an update, but not a delete and recreate.
   */
  const canUpdateRuntime = () => {
    const { runtime: existingRuntime } = getExistingEnvironmentConfig();
    const { runtime: desiredRuntime } = getDesiredEnvironmentConfig();

    return !(
      !existingRuntime ||
      !desiredRuntime ||
      desiredRuntime.cloudService !== existingRuntime.cloudService ||
      desiredRuntime.toolDockerImage !== existingRuntime.toolDockerImage ||
      desiredRuntime.jupyterUserScriptUri !== existingRuntime.jupyterUserScriptUri ||
      (desiredRuntime.cloudService === cloudServices.GCE
        ? desiredRuntime.persistentDiskAttached !== existingRuntime.persistentDiskAttached ||
          (desiredRuntime.persistentDiskAttached ? !canUpdatePersistentDisk() : desiredRuntime.diskSize < existingRuntime.diskSize)
        : desiredRuntime.masterDiskSize < existingRuntime.masterDiskSize ||
          (desiredRuntime.numberOfWorkers > 0 && existingRuntime.numberOfWorkers === 0) ||
          (desiredRuntime.numberOfWorkers === 0 && existingRuntime.numberOfWorkers > 0) ||
          desiredRuntime.workerMachineType !== existingRuntime.workerMachineType ||
          desiredRuntime.workerDiskSize !== existingRuntime.workerDiskSize)
    );
  };

  /**
   * Whether the selection state entails an update action on the disk.
   * Only a size increase entails an update; if the size will decrease
   * a delete and recreate is necessary.
   */
  const canUpdatePersistentDisk = () => {
    const { persistentDisk: existingPersistentDisk } = getExistingEnvironmentConfig();
    const { persistentDisk: desiredPersistentDisk } = getDesiredEnvironmentConfig();
    const isDownsizing = () => desiredPersistentDisk.size < existingPersistentDisk.size;
    return existingPersistentDisk && desiredPersistentDisk && !isDownsizing();
  };

  const getExistingEnvironmentConfig = () =>
    buildExistingEnvironmentConfig(computeConfig, currentRuntimeDetails, currentPersistentDiskDetails, isDataproc(runtimeType));

  const getDesiredEnvironmentParams = () => ({
    desiredRuntimeType: runtimeType,
    timeoutInMinutes,
    deleteDiskSelected,
    upgradeDiskSelected,
    jupyterUserScriptUri,
    isCustomSelectedImage,
    customImageUrl,
    selectedImage,
  });

  // TODO: converge type with getExistingEnvironmentConfig
  const getDesiredEnvironmentConfig = () => buildDesiredEnvironmentConfig(getExistingEnvironmentConfig(), viewMode, getDesiredEnvironmentParams());

  /**
   * Transforms the new environment config into the shape of a disk returned
   * from leonardo. The cost calculation functions expect that shape, so this
   * is necessary to compute the cost for potential new disk configurations.
   */
  const formatDiskForCosts = () => {
    const { persistentDisk: { size = 0, diskType = defaultPersistentDiskType.value } = {} } = getDesiredEnvironmentConfig();
    const pdType = pdTypeFromDiskType(diskType);
    return { size, status: 'Ready', diskType: pdType };
  };

  /**
   * Transforms the desired environment config into the shape of runtime config
   * returned from Leonardo. The cost calculation functions expect that shape,
   * so this is necessary to compute the cost for potential new configurations.
   */
  const formatRuntimeConfigForCosts = () => {
    const { runtime: desiredRuntime, autopauseThreshold: desiredAutopauseThreshold } = getDesiredEnvironmentConfig();
    const toolLabel = getToolLabelFromCloudEnv(desiredRuntime);
    const gceMachineType = desiredRuntime.machineType || getDefaultMachineType(false, toolLabel);
    // Hack: uppercase the region to "normalize" it - TODO rely on the real RuntimeConfig type
    const normalizedRegion = desiredRuntime.region.toUpperCase();
    const config = {
      cloudService: desiredRuntime.cloudService,
      autopauseThreshold: desiredAutopauseThreshold,
      ...(desiredRuntime.cloudService === cloudServices.GCE
        ? {
            machineType: gceMachineType,
            region: desiredRuntime.region,
            normalizedRegion,
            zone: desiredRuntime.zone,
            ...(desiredRuntime.gpuConfig ? { gpuConfig: desiredRuntime.gpuConfig } : {}),
            diskSize: desiredRuntime.bootDiskSize,
          }
        : {
            region: desiredRuntime.region,
            normalizedRegion,
            masterMachineType: desiredRuntime.masterMachineType || defaultDataprocMachineType,
            masterDiskSize: desiredRuntime.masterDiskSize,
            numberOfWorkers: desiredRuntime.numberOfWorkers,
            componentGatewayEnabled: computeConfig.componentGatewayEnabled,
            numberOfPreemptibleWorkers: desiredRuntime.numberOfPreemptibleWorkers || 0,
            workerMachineType: desiredRuntime.workerMachineType,
            workerDiskSize: desiredRuntime.workerDiskSize || 0,
          }),
    };
    return config;
  };

  const getWorkspaceObject = () => workspace?.workspace;

  const hasAttachedDisk = () => {
    const { runtime: existingRuntime } = getExistingEnvironmentConfig();
    return existingRuntime?.persistentDiskAttached;
  };

  const hasChanges = () => {
    const existingConfig = getExistingEnvironmentConfig();
    const desiredConfig = getDesiredEnvironmentConfig();

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const diffConfigs = (self, other) => {
      const isEqualAtKey = (value, key) => _.equals(other[key], value);
      return _.omitBy(isEqualAtKey, self);
    };

    const isEqualConfigs = _.isEqual(existingConfig, desiredConfig);

    return !isEqualConfigs;
  };

  /**
   * Original diagram (without PD) for update runtime logic:
   * https://drive.google.com/file/d/1mtFFecpQTkGYWSgPlaHksYaIudWHa0dY/view
   */
  const isStopRequired = () => {
    const { runtime: existingRuntime } = getExistingEnvironmentConfig();
    const { runtime: desiredRuntime } = getDesiredEnvironmentConfig();

    return (
      canUpdateRuntime() &&
      (existingRuntime.cloudService === cloudServices.GCE
        ? existingRuntime.machineType !== desiredRuntime.machineType
        : existingRuntime.masterMachineType !== desiredRuntime.masterMachineType)
    );
  };

  const makeImageInfo = (style) => {
    const hasSelectedImage = selectedImage || isCustomSelectedImage;
    // Only Terra-maintained images have a changelog in terra-docker.
    const isCommunityRStudio = selectedImage?.isRStudio && !terraMaintainedRStudioImageIds.includes(selectedImage?.id);
    const shouldDisable = !hasSelectedImage || selectedImage?.isCommunity || isCommunityRStudio;
    const changelogUrl = hasSelectedImage
      ? `https://github.com/DataBiosphere/terra-docker/blob/master/${_.replace('_legacy', '', selectedImage?.id)}/CHANGELOG.md`
      : '';

    return div({ style: { whiteSpace: 'pre', ...style } }, [
      div({ style: Style.proportionalNumbers }, ['Updated: ', selectedImage?.updated ? formatDate(selectedImage.updated) : null]),
      h(
        Link,
        {
          href: changelogUrl,
          disabled: shouldDisable,
          ...Utils.newTabLinkProps,
        },
        ['Version: ', selectedImage?.version || null]
      ),
      h(ClipboardButton, {
        text: selectedImage?.url,
        style: { marginLeft: '0.5rem' },
        'aria-label': 'clipboard',
        tooltip: 'Copy the image version',
      }),
    ]);
  };

  const sendCloudEnvironmentMetrics = () => {
    const { runtime: desiredRuntime, persistentDisk: desiredPersistentDisk, hasGpu: desiredRuntimeHasGpu } = getDesiredEnvironmentConfig();
    const { runtime: existingRuntime, persistentDisk: existingPersistentDisk } = getExistingEnvironmentConfig();
    const desiredMachineType =
      desiredRuntime && (desiredRuntime.cloudService === cloudServices.GCE ? desiredRuntime.machineType : desiredRuntime.masterMachineType);
    const existingMachineType =
      existingRuntime && (existingRuntime?.cloudService === cloudServices.GCE ? existingRuntime.machineType : existingRuntime.masterMachineType);
    const { cpu: desiredRuntimeCpus, memory: desiredRuntimeMemory } = findMachineType(desiredMachineType);
    const { cpu: existingRuntimeCpus, memory: existingRuntimeMemory } = findMachineType(existingMachineType);
    const metricsEvent = Utils.cond(
      [viewMode === 'deleteEnvironment', () => 'cloudEnvironmentDelete'],
      [!!existingRuntime, () => 'cloudEnvironmentUpdate'],
      () => 'cloudEnvironmentCreate'
    );

    Metrics().captureEvent(Events[metricsEvent], {
      ...extractWorkspaceDetails(getWorkspaceObject()),
      ..._.mapKeys((key) => `desiredRuntime_${key}`, desiredRuntime),
      desiredRuntime_exists: !!desiredRuntime,
      desiredRuntime_cpus: desiredRuntime ? desiredRuntimeCpus : undefined,
      desiredRuntime_gpuEnabled: desiredRuntime ? desiredRuntimeHasGpu : undefined,
      desiredRuntime_memory: desiredRuntime ? desiredRuntimeMemory : undefined,
      desiredRuntime_costPerHour: desiredRuntime ? runtimeConfigCost(formatRuntimeConfigForCosts()) : undefined,
      desiredRuntime_pausedCostPerHour: desiredRuntime ? runtimeConfigBaseCost(formatRuntimeConfigForCosts()) : undefined,
      ..._.mapKeys((key) => `existingRuntime_${key}`, existingRuntime),
      existingRuntime_exists: !!existingRuntime,
      existingRuntime_cpus: existingRuntime ? existingRuntimeCpus : undefined,
      existingRuntime_memory: existingRuntime ? existingRuntimeMemory : undefined,
      ..._.mapKeys((key) => `desiredPersistentDisk_${key}`, desiredPersistentDisk),
      desiredPersistentDisk_diskType: desiredPersistentDisk?.diskType,
      desiredPersistentDisk_costPerMonth: desiredPersistentDisk
        ? getPersistentDiskCostMonthly(formatDiskForCosts(), computeConfig.computeRegion)
        : undefined,
      ..._.mapKeys((key) => `existingPersistentDisk_${key}`, existingPersistentDisk),
      existingPersistentDisk_diskType: existingPersistentDisk?.diskType,
      isDefaultConfig: !currentRuntimeDetails,
      selectedLeoImage: selectedImage?.url,
      isCustomImage: isCustomSelectedImage,
      tool,
      application: tool,
    });
  };

  const updateComputeConfig = _.curry((key, value) => setComputeConfig(_.set(key, value)));

  const willDeleteBuiltinDisk = () => {
    const { runtime: existingRuntime } = getExistingEnvironmentConfig();
    return (existingRuntime?.diskSize || existingRuntime?.masterDiskSize) && !canUpdateRuntime();
  };

  const willDeletePersistentDisk = () => {
    const { persistentDisk: existingPersistentDisk } = getExistingEnvironmentConfig();
    return existingPersistentDisk && !canUpdatePersistentDisk();
  };

  const willDetachPersistentDisk = () => {
    const { runtime: desiredRuntime } = getDesiredEnvironmentConfig();
    return desiredRuntime.cloudService === cloudServices.DATAPROC && hasAttachedDisk();
  };

  const willRequireDowntime = () => {
    const { runtime: existingRuntime } = getExistingEnvironmentConfig();
    return existingRuntime && (!canUpdateRuntime() || isStopRequired());
  };

  const updateComputeLocation = (location, locationType) => {
    const { computeZone, computeRegion } = getRegionInfo(location, locationType);
    updateComputeConfig('computeZone', computeZone);
    updateComputeConfig('computeRegion', computeRegion);
  };

  const isDifferentLocation = () => {
    if (isLocationMultiRegion(location)) {
      // For a US multi-regional bucket, the computeRegion needs to be US-CENTRAL1 in order to be considered "in the same location".
      // Currently, multi-regions can only be selected via the API (not presented as an option in Terra).
      return computeConfig.computeRegion !== defaultComputeRegion;
    }
    // If the bucket is regional, we can easily compare the bucketLocation with the compute region.
    return computeConfig.computeRegion !== location;
  };

  const getLocationTooltip = (computeExists, bucketLocation) =>
    Utils.cond(
      [
        computeExists,
        () => 'Cannot update the location of an existing cloud environment. Delete your cloud environment to create a new one in a different region.',
      ],
      [isUSLocation(bucketLocation), () => 'Currently US workspaces can only have US cloud environments.'],
      [Utils.DEFAULT, () => 'Cloud environments run in the same region as the workspace bucket and can be changed as a beta feature.']
    );
  // Helper functions -- end

  const handleImageChanged = ({ requiresSpark, toolLabel, isTerraSupported } = {}) => {
    const isDataprocBefore = !!isDataproc(runtimeType);
    const isDataprocNow = !!requiresSpark;
    if (isDataprocBefore !== isDataprocNow) {
      setRuntimeType(isDataprocNow ? runtimeTypes.dataprocSingleNode : runtimeTypes.gceVm);
      updateComputeConfig('componentGatewayEnabled', isDataprocNow);
      const machineType = getDefaultMachineType(isDataprocNow, toolLabel);
      updateComputeConfig('masterMachineType', machineType);
      if (isDataprocNow && computeConfig.masterDiskSize < defaultDataprocMasterDiskSize) {
        updateComputeConfig('masterDiskSize', defaultDataprocMasterDiskSize);
      }
    }
    if (isTerraSupported) {
      setTimeoutInMinutes(null);
    }
  };

  const onSelectGcpComputeImageSection = (image, isCustomImage) => {
    if (image?.url !== selectedImage?.url || !!isCustomImage !== !!isCustomSelectedImage) {
      setSelectedImage(image);
      setIsCustomSelectedImage(isCustomImage);
      handleImageChanged(image);
    }
  };

  // Lifecycle
  useEffect(() => {
    Metrics().captureEvent(Events.cloudEnvironmentConfigOpen, {
      existingConfig: !!currentRuntime,
      ...extractWorkspaceDetails(workspace?.workspace),
    });
  }, [currentRuntime, workspace?.workspace]);

  useEffect(() => {
    // Can't pass an async function into useEffect so we define the function in the body and then call it
    const doUseCurrentRuntime = _.flow(
      withErrorReporting('Error loading cloud environment'),
      Utils.withBusyState(setLoading)
    )(async () => {
      const [runtimeDetails, persistentDiskDetails] = await Promise.all([
        currentRuntime ? Runtimes().runtime(currentRuntime.googleProject, currentRuntime.runtimeName).details() : null,
        currentDisk ? leoDiskProvider.details(currentDisk) : null,
      ]);
      const diskTypeName = persistentDiskDetails?.diskType?.value ?? persistentDiskDetails?.diskType;
      setCurrentRuntimeDetails(runtimeDetails);
      setCurrentPersistentDiskDetails(
        persistentDiskDetails
          ? {
              ...persistentDiskDetails,
              diskType: diskTypeName,
            }
          : null
      );
      setJupyterUserScriptUri(runtimeDetails?.jupyterUserScriptUri ?? '');

      const runtimeImageUrl = getImageUrlFromRuntime(runtimeDetails);
      const locationType = getLocationType(location);
      const { computeZone, computeRegion } = getRegionInfo(location || defaultLocation, locationType);
      const runtimeConfig = runtimeDetails?.runtimeConfig;
      const gpuConfig = runtimeConfig?.gpuConfig;
      const autopauseThresholdCalculated = runtimeDetails?.autopauseThreshold ?? defaultAutopauseThreshold;
      const newRuntimeType = Utils.switchCase(
        runtimeConfig?.cloudService,
        [cloudServices.DATAPROC, () => (runtimeConfig.numberOfWorkers === 0 ? runtimeTypes.dataprocSingleNode : runtimeTypes.dataprocCluster)],
        [cloudServices.GCE, () => runtimeTypes.gceVm],
        [Utils.DEFAULT, () => runtimeTypes.gceVm] // for when there's no existing runtime
      );
      const masterDiskSize = Utils.cond(
        [!!runtimeConfig?.diskSize, () => runtimeConfig.diskSize],
        [!!runtimeConfig?.masterDiskSize, () => runtimeConfig.masterDiskSize],
        () => defaultDataprocMasterDiskSize
      );

      setCustomImageUrl(runtimeImageUrl ?? '');
      setRuntimeType(newRuntimeType);
      setComputeConfig({
        bootDiskSize: runtimeConfig?.bootDiskSize ?? defaultGceBootDiskSize,
        diskSize: persistentDiskDetails?.size || defaultGcePersistentDiskSize,
        diskType: diskTypeName ?? defaultPersistentDiskType.value,
        masterMachineType: runtimeConfig?.masterMachineType || runtimeConfig?.machineType,
        masterDiskSize,
        numberOfWorkers: runtimeConfig?.numberOfWorkers || 2,
        componentGatewayEnabled: runtimeConfig?.componentGatewayEnabled || isDataprocCluster(newRuntimeType),
        numberOfPreemptibleWorkers: runtimeConfig?.numberOfPreemptibleWorkers || 0,
        workerMachineType: runtimeConfig?.workerMachineType || defaultDataprocMachineType,
        workerDiskSize: runtimeConfig?.workerDiskSize || defaultDataprocWorkerDiskSize,
        gpuEnabled: !!gpuConfig && isGce(newRuntimeType),
        hasGpu: !!gpuConfig,
        gpuType: gpuConfig?.gpuType || defaultGpuType,
        numGpus: gpuConfig?.numOfGpus || defaultNumGpus,
        autopauseThreshold: autopauseThresholdCalculated,
        computeZone,
        computeRegion,
      });
    });

    doUseCurrentRuntime();
  }, [currentRuntime, currentDisk, location]);

  // Render functions -- begin
  const renderActionButton = () => {
    const { runtime: existingRuntime, hasGpu } = getExistingEnvironmentConfig();
    const { runtime: desiredRuntime } = getDesiredEnvironmentConfig();
    const commonButtonProps = Utils.cond(
      [loading, () => ({ disabled: true, tooltip: 'Loading cloud environments' })],
      [
        hasGpu && viewMode !== 'deleteEnvironment',
        () => ({
          disabled: true,
          tooltip: 'Cloud compute with GPU(s) cannot be updated. Please delete it and create a new one.',
        }),
      ],
      [
        computeConfig.gpuEnabled && _.isEmpty(getValidGpuTypesForZone(computeConfig.computeZone)) && viewMode !== 'deleteEnvironmentOptions',
        () => ({ disabled: true, tooltip: 'GPUs not available in this location.' }),
      ],
      [
        !!currentPersistentDiskDetails &&
          currentPersistentDiskDetails.zone.toUpperCase() !== computeConfig.computeZone &&
          viewMode !== 'deleteEnvironment',
        () => ({
          disabled: true,
          tooltip: 'Cannot create environment in location differing from existing persistent disk location.',
        }),
      ],
      [!hasChanges() && viewMode !== 'deleteEnvironment', () => ({ disabled: true })],
      [errors, () => ({ disabled: true, tooltip: Utils.summarizeErrors(errors) })],
      () => ({ disabled: false })
    );

    const isRuntimeError = existingRuntime?.status === 'Error';
    const isSameImage = existingRuntime?.toolDockerImage === desiredRuntime?.toolDockerImage;
    const isUpdateDisabledByRuntimeStatus = getIsRuntimeBusy(currentRuntimeDetails) || (isRuntimeError && isSameImage);

    const canShowWarning = viewMode === undefined;
    const canShowEnvironmentWarning = _.includes(viewMode, [undefined, 'customImageWarning']);

    return Utils.cond(
      [
        canShowWarning && isCustomSelectedImage && !isSameImage,
        () => h(ButtonPrimary, { ...commonButtonProps, onClick: () => setViewMode('customImageWarning') }, ['Next']),
      ],
      [
        canShowEnvironmentWarning && (willDeleteBuiltinDisk() || willDeletePersistentDisk() || willRequireDowntime() || willDetachPersistentDisk()),
        () => h(ButtonPrimary, { ...commonButtonProps, onClick: () => setViewMode('environmentWarning') }, ['Next']),
      ],
      [
        canShowWarning && isDifferentLocation(),
        () =>
          h(
            ButtonPrimary,
            {
              ...commonButtonProps,
              onClick: () => setViewMode('differentLocationWarning'),
            },
            ['Next']
          ),
      ],
      [
        canShowWarning && !isUSLocation(computeConfig.computeRegion),
        () => h(ButtonPrimary, { ...commonButtonProps, onClick: () => setViewMode('nonUSLocationWarning') }, ['Next']),
      ],
      () =>
        h(
          ButtonPrimary,
          {
            ...commonButtonProps,
            disabled: isUpdateDisabledByRuntimeStatus || commonButtonProps.disabled || !canEditWorkspace(workspace).value,
            onClick: () => {
              applyChanges();
            },
            tooltipSide: 'left',
            tooltip: Utils.cond(
              [isUpdateDisabledByRuntimeStatus, () => `Cannot perform change on environment in (${currentRuntimeDetails.status}) status`],
              [commonButtonProps.disabled, () => commonButtonProps.tooltip],
              [!canEditWorkspace(workspace).value, () => canEditWorkspace(workspace).message],
              () => 'Update Environment'
            ),
          },
          [Utils.cond([viewMode === 'deleteEnvironment', () => 'Delete'], [existingRuntime, () => 'Update'], () => 'Create')]
        )
    );
  };

  const renderCustomTimeoutInMinutes = () => {
    return h(IdContainer, [
      (id) =>
        h(div, {}, [
          div({ style: { margin: '0.5rem 0' } }, [
            label({ htmlFor: id, style: { ...computeStyles.label } }, ['Creation Timeout Limit']),
            h(InfoBox, { style: { marginLeft: '0.5rem' } }, [
              'Custom and Legacy image creation may take longer than the default 10 minute timeout window. ' +
                'To avoid an error, you may enter a value between 10 and 30 minutes.',
            ]),
          ]),
          div(
            {
              style: {
                display: 'grid',
                alignItems: 'center',
                gridGap: '0.7rem',
                gridTemplateColumns: '4.5rem 9.5rem',
                marginTop: '0.75rem',
              },
            },
            [
              h(NumberInput, {
                id,
                min: 10,
                max: 30,
                isClearable: false,
                onlyInteger: true,
                value: timeoutInMinutes,
                placeholder: '10',
                onChange: (value) => setTimeoutInMinutes(value),
                'aria-label': 'Minutes of processing before failure',
              }),
              span('Minutes'),
            ]
          ),
        ]),
    ]);
  };

  const renderApplicationConfigurationSection = () => {
    return div({ style: computeStyles.whiteBoxContainer }, [
      h(IdContainer, [
        (id) =>
          h(Fragment, [
            div({ style: { marginBottom: '0.5rem' } }, [
              label({ htmlFor: id, style: computeStyles.label }, ['Application configuration']),
              h(InfoBox, { style: { marginLeft: '0.5rem' } }, [
                'The software application + programming languages + packages used when you create your cloud environment. ',
              ]),
            ]),
            div({ style: { height: 45 } }, [
              h(GcpComputeImageSection, {
                id,
                'aria-label': 'Select Environment',
                onSelect: onSelectGcpComputeImageSection,
                tool,
                currentRuntime: currentRuntimeDetails,
              }),
            ]),
          ]),
      ]),
      isCustomSelectedImage
        ? h(Fragment, [
            h(IdContainer, [
              (id) =>
                h(Fragment, [
                  label(
                    {
                      htmlFor: id,
                      style: { ...computeStyles.label, display: 'block', margin: '0.5rem 0' },
                    },
                    ['Container image']
                  ),
                  div({ style: { height: 52 } }, [
                    h(ValidatedInput, {
                      inputProps: {
                        id,
                        placeholder: '<image name>:<tag>',
                        value: customImageUrl,
                        onChange: setCustomImageUrl,
                      },
                      error: Utils.summarizeErrors(customImageUrl && errors?.customImageUrl),
                    }),
                  ]),
                ]),
            ]),
            div([
              'Custom environments ',
              b(['must ']),
              'be based off ',
              ...Utils.switchCase(
                tool,
                [runtimeToolLabels.RStudio, () => ['the ', h(Link, { href: anVILRStudioImage, ...Utils.newTabLinkProps }, ['AnVIL RStudio image'])]],
                [
                  runtimeToolLabels.Jupyter,
                  () => ['one of the ', h(Link, { href: terraBaseImages, ...Utils.newTabLinkProps }, ['Terra Jupyter Notebook base images'])],
                ]
              ),
            ]),
          ])
        : h(Fragment, [
            div({ style: { display: 'flex' } }, [
              h(Link, { onClick: () => setViewMode('packages') }, ['What’s installed on this environment?']),
              makeImageInfo({ marginLeft: 'auto' }),
            ]),
          ]),
      h(IdContainer, [
        (id) =>
          div({ style: { marginTop: '0.5rem' } }, [
            label({ htmlFor: id, style: computeStyles.label }, [
              'Startup script',
              span({ style: { ...computeStyles.value, fontStyle: 'italic' } }, [
                ' Optional',
                h(
                  Link,
                  {
                    style: { marginLeft: '1rem', verticalAlign: 'top' },
                    href: 'https://support.terra.bio/hc/en-us/articles/360058193872-Preconfigure-a-Cloud-Environment-with-a-startup-script',
                    ...Utils.newTabLinkProps,
                  },
                  ['Learn more about startup scripts.', icon('pop-out', { size: 12, style: { marginLeft: '0.25rem' } })]
                ),
              ]),
            ]),
            div({ style: { marginTop: '0.5rem' } }, [
              h(TextInput, {
                id,
                placeholder: 'URI',
                value: jupyterUserScriptUri,
                onChange: setJupyterUserScriptUri,
              }),
            ]),
          ]),
      ]),
      !selectedImage?.isTerraSupported ? renderCustomTimeoutInMinutes() : [],
    ]);
  };

  const renderComputeProfileSection = (computeExists) => {
    const { currentNumCpus, currentMemory, validGpuName, validGpuNames, validGpuOptions, validNumGpus, validNumGpusOptions } =
      getValidCpuGpuConfig(mainMachineType);

    const gpuCheckboxDisabled = isDataproc(runtimeType);
    const autoPauseCheckboxEnabled = true;
    const gridStyle = { display: 'grid', gridGap: '1rem', alignItems: 'center', marginTop: '1rem' };
    const gridItemInputStyle = { minWidth: '6rem' };

    return div({ style: { ...computeStyles.whiteBoxContainer, marginTop: '1rem' } }, [
      div({ style: { fontSize: '0.875rem', fontWeight: 600 } }, ['Cloud compute profile']),
      div([
        div(
          {
            style: {
              ...gridStyle,
              gridGap: '.75rem',
              gridTemplateColumns: 'repeat(6, auto)',
              justifyContent: 'flex-start',
            },
          },
          [
            // CPU & Memory Selection
            h(IdContainer, [
              (id) =>
                h(Fragment, [
                  label({ htmlFor: id, style: computeStyles.label }, ['CPUs']),
                  div([
                    h(Select, {
                      id,
                      style: gridItemInputStyle,
                      isSearchable: false,
                      value: currentNumCpus,
                      onChange: ({ value }) => {
                        const mainMachineType = getMainMachineTypeByNumCpus(value);
                        const { validGpuType: newGpuType, validNumGpus: newNumGpus } = getValidCpuGpuConfig(mainMachineType);
                        updateComputeConfig('masterMachineType', mainMachineType);
                        updateComputeConfig('gpuType', newGpuType);
                        updateComputeConfig('numGpus', newNumGpus);
                      },
                      options: _.flow(_.map('cpu'), _.union([currentNumCpus]), _.sortBy(_.identity))(validMachineTypes),
                    }),
                  ]),
                ]),
            ]),
            h(IdContainer, [
              (id) =>
                h(Fragment, [
                  label({ htmlFor: id, style: computeStyles.label }, ['Memory (GB)']),
                  div([
                    h(Select, {
                      id,
                      style: gridItemInputStyle,
                      isSearchable: false,
                      value: currentMemory,
                      onChange: ({ value }) => {
                        const mainMachineType = getMainMachineTypeByMemory(currentNumCpus, value);
                        const { validGpuType: newGpuType, validNumGpus: newNumGpus } = getValidCpuGpuConfig(mainMachineType);
                        updateComputeConfig('masterMachineType', mainMachineType);
                        updateComputeConfig('gpuType', newGpuType);
                        updateComputeConfig('numGpus', newNumGpus);
                      },
                      options: _.flow(
                        _.filter({ cpu: currentNumCpus }),
                        _.map('memory'),
                        _.union([currentMemory]),
                        _.sortBy(_.identity)
                      )(validMachineTypes),
                    }),
                  ]),
                ]),
            ]),
            // Disk Selection
            !isPersistentDisk
              ? h(DataprocDiskSelector, {
                  value: computeConfig.masterDiskSize,
                  onChange: updateComputeConfig('masterDiskSize'),
                })
              : div({ style: { gridColumnEnd: 'span 2' } }),
          ]
        ),
        // GPU Enabling
        isGce(runtimeType) &&
          div({ style: { gridColumnEnd: 'span 6', marginTop: '1.5rem' } }, [
            h(
              LabeledCheckbox,
              {
                checked: computeConfig.gpuEnabled,
                disabled: gpuCheckboxDisabled,
                onChange: updateComputeConfig('gpuEnabled'),
              },
              [
                span(['Enable GPUs ', betaVersionTag]),
                h(
                  Link,
                  {
                    style: { marginLeft: '1rem', verticalAlign: 'top' },
                    href: 'https://support.terra.bio/hc/en-us/articles/4403006001947',
                    ...Utils.newTabLinkProps,
                  },
                  [
                    'Learn more about GPU cost and restrictions.',
                    icon('pop-out', {
                      size: 12,
                      style: { marginLeft: '0.25rem' },
                    }),
                  ]
                ),
              ]
            ),
          ]),
        // GPU Selection
        computeConfig.gpuEnabled &&
          isGce(runtimeType) &&
          div({ style: { ...gridStyle, gridTemplateColumns: '0.75fr 12rem 1fr 5.5rem 1fr 5.5rem' } }, [
            h(Fragment, [
              h(IdContainer, [
                (id) =>
                  h(Fragment, [
                    label({ htmlFor: id, style: computeStyles.label }, ['GPU type']),
                    div([
                      h(Select, {
                        id,
                        isSearchable: false,
                        value: validGpuName,
                        onChange: ({ value }) => updateComputeConfig('gpuType', _.get('type', _.find({ name: value }, validGpuOptions))),
                        options: validGpuNames,
                      }),
                    ]),
                  ]),
              ]),
              h(IdContainer, [
                (id) =>
                  h(Fragment, [
                    label({ htmlFor: id, style: computeStyles.label }, ['GPUs']),
                    div([
                      h(Select, {
                        id,
                        isSearchable: false,
                        value: validNumGpus,
                        onChange: ({ value }) =>
                          updateComputeConfig(
                            'numGpus',
                            _.get(
                              'numGpus',
                              _.find(
                                {
                                  type: computeConfig.gpuType,
                                  numGpus: value,
                                },
                                validGpuOptions
                              )
                            )
                          ),
                        options: validNumGpusOptions,
                      }),
                    ]),
                  ]),
              ]),
            ]),
          ]),
        div({ style: gridStyle }, [
          h(IdContainer, [
            (id) =>
              div({ style: { gridColumnEnd: 'span 4', marginTop: '0.5rem' } }, [
                label({ htmlFor: id, style: computeStyles.label }, ['Compute type']),
                (selectedImage?.isRStudio || selectedImage?.requiresSpark) &&
                  h(InfoBox, { style: { marginLeft: '0.5rem' } }, [
                    'Only the compute types compatible with the selected application configuration are made available below.',
                  ]),
                div({ style: { display: 'flex', alignItems: 'center', marginTop: '0.5rem' } }, [
                  div({ style: { flex: 1, marginRight: '2rem' } }, [
                    h(Select, {
                      id,
                      isSearchable: false,
                      value: runtimeType,
                      onChange: ({ value }) => {
                        setRuntimeType(value);
                        const defaultMachineTypeForSelectedValue = getDefaultMachineType(isDataproc(value), selectedImage?.toolLabel);
                        // we need to update the compute config if the current value is different than the default for the dropdown option
                        if (isMachineTypeSmaller(computeConfig.masterMachineType, defaultMachineTypeForSelectedValue)) {
                          updateComputeConfig('masterMachineType', defaultMachineTypeForSelectedValue);
                        }
                        updateComputeConfig('componentGatewayEnabled', isDataproc(value));
                      },
                      options: [
                        { value: runtimeTypes.gceVm, isDisabled: selectedImage?.requiresSpark },
                        { value: runtimeTypes.dataprocSingleNode, isDisabled: selectedImage?.isRStudio },
                        { value: runtimeTypes.dataprocCluster, isDisabled: selectedImage?.isRStudio },
                      ],
                    }),
                  ]),
                  shouldDisplaySparkConsoleLink &&
                    span([
                      h(
                        Link,
                        {
                          disabled: !canManageSparkConsole,
                          tooltip: !canManageSparkConsole && 'You must have a running Spark cluster or a master node.',
                          onClick: () => setViewMode('sparkConsole'),
                        },
                        ['Manage and monitor Spark console']
                      ),
                    ]),
                ]),
              ]),
          ]),
        ]),
      ]),
      div({ style: { gridColumnEnd: 'span 6', marginTop: '1.5rem' } }, [
        h(
          LabeledCheckbox,
          {
            checked: isAutopauseEnabled(computeConfig.autopauseThreshold),
            disabled: !autoPauseCheckboxEnabled,
            onChange: (v) => updateComputeConfig('autopauseThreshold', getAutopauseThreshold(v)),
          },
          [
            span(
              {
                style: {
                  marginLeft: '0.5rem',
                  ...computeStyles.label,
                  verticalAlign: 'top',
                },
              },
              [span(['Enable autopause'])]
            ),
          ]
        ),
        h(
          Link,
          {
            style: { marginLeft: '1rem', verticalAlign: 'top' },
            href: 'https://support.terra.bio/hc/en-us/articles/360029761352-Preventing-runaway-costs-with-Cloud-Environment-autopause-#h_27c11f46-a6a7-4860-b5e7-fac17df2b2b5',
            ...Utils.newTabLinkProps,
          },
          ['Learn more about autopause.', icon('pop-out', { size: 12, style: { marginLeft: '0.25rem' } })]
        ),
        div(
          {
            style: {
              ...gridStyle,
              gridGap: '0.7rem',
              gridTemplateColumns: '4.5rem 9.5rem',
              marginTop: '0.75rem',
            },
          },
          [
            h(NumberInput, {
              min: 1,
              max: 999,
              isClearable: false,
              onlyInteger: true,
              value: computeConfig.autopauseThreshold,
              hidden: !isAutopauseEnabled(computeConfig.autopauseThreshold),
              tooltip: !isAutopauseEnabled(computeConfig.autopauseThreshold) ? 'Autopause must be enabled to configure pause time.' : undefined,
              onChange: updateComputeConfig('autopauseThreshold'),
              'aria-label': 'Minutes of inactivity before autopausing',
            }),
            span({ hidden: !isAutopauseEnabled(computeConfig.autopauseThreshold) }, ['minutes of inactivity']),
          ]
        ),
      ]),
      isDataprocCluster(runtimeType) &&
        fieldset({ style: { margin: '1.5rem 0 0', border: 'none', padding: 0 } }, [
          legend({ style: { padding: 0, ...computeStyles.label } }, ['Worker config']),
          // grid styling in a div because of display issues in chrome: https://bugs.chromium.org/p/chromium/issues/detail?id=375693
          div(
            {
              style: {
                ...gridStyle,
                gridGap: '.75rem',
                gridTemplateColumns: '0.25fr 5rem 1fr 5.5rem 1fr 5.5rem',
                marginTop: '0.75rem',
              },
            },
            [
              h(IdContainer, [
                (id) =>
                  h(Fragment, [
                    label({ htmlFor: id, style: computeStyles.label }, ['Workers']),
                    h(NumberInput, {
                      id,
                      min: 2,
                      isClearable: false,
                      onlyInteger: true,
                      value: computeConfig.numberOfWorkers,
                      disabled: !canUpdateNumberOfWorkers,
                      tooltip: !canUpdateNumberOfWorkers ? 'Cloud Compute must be in Running status to change number of workers.' : undefined,
                      onChange: updateComputeConfig('numberOfWorkers'),
                    }),
                  ]),
              ]),
              h(IdContainer, [
                (id) =>
                  h(Fragment, [
                    label({ htmlFor: id, style: computeStyles.label }, ['Preemptibles']),
                    h(NumberInput, {
                      id,
                      min: 0,
                      isClearable: false,
                      onlyInteger: true,
                      value: computeConfig.numberOfPreemptibleWorkers,
                      disabled: !canUpdateNumberOfWorkers,
                      tooltip: !canUpdateNumberOfWorkers ? 'Cloud Compute must be in Running status to change number of preemptibles' : undefined,
                      onChange: updateComputeConfig('numberOfPreemptibleWorkers'),
                    }),
                  ]),
              ]),
              div({ style: { gridColumnEnd: 'span 2' } }),
              h(WorkerSelector, {
                value: computeConfig.workerMachineType,
                machineTypeOptions: validMachineTypes,
                onChange: updateComputeConfig('workerMachineType'),
              }),
              h(DataprocDiskSelector, {
                value: computeConfig.workerDiskSize,
                onChange: updateComputeConfig('workerDiskSize'),
              }),
            ]
          ),
        ]),
      div({ style: { ...gridStyle, gridTemplateColumns: '0.25fr 8.5rem 1fr 5.5rem 1fr 5rem', marginTop: '1.5rem' } }, [
        h(IdContainer, [
          (id) =>
            div({ style: { gridColumnEnd: 'span 3' } }, [
              label({ htmlFor: id, style: computeStyles.label }, ['Location ']),
              betaVersionTag,
              h(InfoBox, { style: { marginLeft: '0.5rem' } }, [getLocationTooltip(computeExists, location)]),
              div({ style: { marginTop: '0.5rem' } }, [
                h(Select, {
                  id,
                  // Location dropdown is disabled for:
                  // 1) If editing an existing environment (can't update location of existing environments)
                  // 2) Workspace buckets that are either us-central1 or us multi-regional
                  isDisabled: computeExists || isUSLocation(location),
                  isSearchable: false,
                  value: computeConfig.computeRegion,
                  onChange: ({ value, locationType }) => updateComputeLocation(value, locationType),
                  options: getAvailableComputeRegions(location),
                }),
              ]),
            ]),
        ]),
      ]),
    ]);
  };

  // TODO [IA-3348] parameterize and make it a shared function between the equivalent in AzureComputeModal
  const renderCostBreakdown = () => {
    return div(
      {
        style: {
          backgroundColor: colors.accent(0.2),
          display: 'flex',
          borderRadius: 5,
          padding: '0.5rem 1rem',
          marginTop: '1rem',
        },
      },
      [
        _.map(
          ({ cost, label, unitLabel }) => {
            return div({ key: label, style: { flex: 1, ...computeStyles.label } }, [
              div({ style: { fontSize: 10 } }, [label]),
              div(
                {
                  style: {
                    color: colors.dark(),
                    marginTop: '0.25rem',
                  },
                },
                [span({ style: { fontSize: 20 } }, [cost]), span([' ', unitLabel])]
              ),
            ]);
          },
          [
            {
              label: 'Running cloud compute cost',
              cost: Utils.formatUSD(runtimeConfigCost(formatRuntimeConfigForCosts())),
              unitLabel: 'per hr',
            },
            {
              label: 'Paused cloud compute cost',
              cost: Utils.formatUSD(runtimeConfigBaseCost(formatRuntimeConfigForCosts())),
              unitLabel: 'per hr',
            },
            {
              label: 'Persistent disk cost',
              cost: isPersistentDisk ? Utils.formatUSD(getPersistentDiskCostMonthly(formatDiskForCosts(), computeConfig.computeRegion)) : 'N/A',
              unitLabel: isPersistentDisk ? 'per month' : '',
            },
          ]
        ),
      ]
    );
  };

  const renderCustomImageWarning = () => {
    return div({ style: { ...computeStyles.drawerContent, ...computeStyles.warningView } }, [
      h(TitleBar, {
        id: titleId,
        hideCloseButton: shouldHideCloseButton,
        style: computeStyles.titleBar,
        title: h(WarningTitle, ['Unverified Docker image']),
        onDismiss,
        onPrevious: () => setViewMode(undefined),
      }),
      div({ style: { lineHeight: 1.5 } }, [
        p([
          'You are about to create a virtual machine using an unverified Docker image. ',
          'Please make sure that it was created by you or someone you trust using ',
          ...Utils.switchCase(
            tool,
            [
              runtimeToolLabels.RStudio,
              () => ['our base ', h(Link, { href: anVILRStudioImage, ...Utils.newTabLinkProps }, ['AnVIL RStudio image.'])],
            ],
            [runtimeToolLabels.Jupyter, () => ['one of our ', h(Link, { href: terraBaseImages, ...Utils.newTabLinkProps }, ['Terra base images.'])]]
          ),
          ' Custom Docker images could potentially cause serious security issues.',
        ]),
        h(Link, { href: safeImageDocumentation, ...Utils.newTabLinkProps }, ['Learn more about creating safe and secure custom Docker images.']),
        p(["If you're confident that your image is safe, you may continue using it. Otherwise, go back to select another image."]),
      ]),
      div({ style: { display: 'flex', justifyContent: 'flex-end', marginTop: '1rem' } }, [renderActionButton()]),
    ]);
  };

  const renderDifferentLocationWarning = () => {
    return div({ style: { ...computeStyles.drawerContent, ...computeStyles.warningView } }, [
      h(TitleBar, {
        id: titleId,
        hideCloseButton: shouldHideCloseButton,
        style: computeStyles.titleBar,
        title: h(WarningTitle, ['Compute location differs from workspace bucket location']),
        onDismiss,
        onPrevious: () => setViewMode(undefined),
      }),
      div({ style: { lineHeight: 1.5 } }, [
        p([
          'This cloud environment will be created in the region ',
          strong([`${computeConfig.computeRegion.toLowerCase()}.`]),
          ' Copying data from your workspace bucket in ',
          strong([`${location.toLowerCase()}`]),
          ' may incur network egress charges. Note that network egress charges are not accounted for in cost estimates.',
        ]),
        h(Link, { href: 'https://support.terra.bio/hc/en-us/articles/360058964552', ...Utils.newTabLinkProps }, [
          'For more information please read the documentation.',
          icon('pop-out', { size: 12, style: { marginLeft: '0.25rem' } }),
        ]),
        p([
          'If you want your VM in ',
          strong([`${computeConfig.computeRegion.toLowerCase()}`]),
          ', continue. Otherwise, go back to select another location.',
        ]),
      ]),
      div({ style: { display: 'flex', justifyContent: 'flex-end', marginTop: '1rem' } }, [renderActionButton()]),
    ]);
  };

  const renderNonUSLocationWarning = () => {
    return div({ style: { ...computeStyles.drawerContent, ...computeStyles.warningView } }, [
      h(TitleBar, {
        id: titleId,
        hideCloseButton: shouldHideCloseButton,
        style: computeStyles.titleBar,
        title: h(WarningTitle, ['Non-US Compute Location']),
        onDismiss,
        onPrevious: () => setViewMode(undefined),
      }),
      div({ style: { lineHeight: 1.5 } }, [
        p(['Having a Cloud Environment outside of the US is currently a beta feature.']),
        h(Link, { href: 'https://support.terra.bio/hc/en-us/articles/360058964552', ...Utils.newTabLinkProps }, [
          'For more information please read the documentation.',
          icon('pop-out', { size: 12, style: { marginLeft: '0.25rem' } }),
        ]),
        p([
          'If you want your VM in ',
          strong([`${computeConfig.computeRegion.toLowerCase()}`]),
          ', continue. Otherwise, go back to select a US location.',
        ]),
      ]),
      div({ style: { display: 'flex', justifyContent: 'flex-end', marginTop: '1rem' } }, [renderActionButton()]),
    ]);
  };

  const renderDebugger = () => {
    const makeHeader = (text) => div({ style: { fontSize: 20, margin: '0.5rem 0' } }, [text]);
    const makeJSON = (value) => {
      const formattedValue = _.mapValues((v) => v ?? `${v}`, value);
      return div(
        {
          style: {
            whiteSpace: 'pre-wrap',
            fontFamily: 'Menlo, monospace',
          },
        },
        [JSON.stringify(formattedValue, null, 2)]
      );
    };
    return showDebugger
      ? div(
          {
            style: {
              position: 'fixed',
              top: 0,
              left: 0,
              bottom: 0,
              right: '50vw',
              backgroundColor: 'white',
              padding: '1rem',
              overflowY: 'auto',
            },
          },
          [
            h(
              Link,
              {
                'aria-label': 'Hide debugger',
                onClick: () => setShowDebugger(false),
                style: { position: 'absolute', top: 0, right: 0 },
              },
              ['x']
            ),
            makeHeader('Old Environment Config'),
            makeJSON(getExistingEnvironmentConfig()),
            makeHeader('New Environment Config'),
            makeJSON(getDesiredEnvironmentConfig()),
            makeHeader('Misc'),
            makeJSON({
              canUpdateRuntime: !!canUpdateRuntime(),
              willDeleteBuiltinDisk: !!willDeleteBuiltinDisk(),
              willDeletePersistentDisk: !!willDeletePersistentDisk(),
              willRequireDowntime: !!willRequireDowntime(),
              hasChanges: !!hasChanges(),
            }),
          ]
        )
      : h(
          Link,
          {
            'aria-label': 'Show debugger',
            onClick: () => setShowDebugger(true),
            style: { position: 'fixed', top: '1em', left: '1em', color: 'white', backgroundColor: 'darkolivegreen' },
          },
          ['SHOW DEBUGGER']
        );
  };

  const renderEnvironmentWarning = () => {
    const { runtime: existingRuntime } = getExistingEnvironmentConfig();
    const desiredToolLabel = selectedImage?.toolLabel;
    const desiredToolLabelPhrase = isCustomSelectedImage ? 'a custom image' : strong([desiredToolLabel]);

    return div({ style: { ...computeStyles.drawerContent, ...computeStyles.warningView } }, [
      h(TitleBar, {
        id: titleId,
        style: computeStyles.titleBar,
        hideCloseButton: shouldHideCloseButton,
        title: h(WarningTitle, [
          Utils.cond(
            [willDetachPersistentDisk(), () => 'Replace application configuration and cloud compute profile for Spark'],
            [willDeleteBuiltinDisk() || willDeletePersistentDisk(), () => 'Data will be deleted'],
            [willRequireDowntime(), () => 'Downtime required']
          ),
        ]),
        onDismiss,
        onPrevious: () => {
          setViewMode(undefined);
          setDeleteDiskSelected(false);
        },
      }),
      div({ style: { lineHeight: 1.5 } }, [
        Utils.cond(
          [
            willDetachPersistentDisk(),
            () =>
              h(Fragment, [
                div([
                  'You have requested to replace your existing application configuration and cloud compute profile to ones that support Spark. ',
                  'This type of cloud compute does not support the persistent disk feature.',
                ]),
                div(
                  {
                    style: {
                      margin: '1rem 0 0.5rem',
                      fontSize: 16,
                      fontWeight: 600,
                    },
                  },
                  ['What would you like to do with your disk?']
                ),
                DeleteDiskChoices({
                  persistentDiskCostDisplay: Utils.formatUSD(getPersistentDiskCostMonthly(currentPersistentDiskDetails, computeConfig.computeRegion)),
                  deleteDiskSelected,
                  setDeleteDiskSelected,
                  toolLabel: existingRuntime ? getToolLabelFromCloudEnv(existingRuntime) : undefined,
                  cloudService: existingRuntime?.cloudService,
                }),
              ]),
          ],
          [
            willDeleteBuiltinDisk(),
            () =>
              h(Fragment, [
                p([
                  'This change requires rebuilding your cloud environment, which will ',
                  span({ style: { fontWeight: 600 } }, ['delete all files on built-in hard disk.']),
                ]),
                existingRuntime?.tool === 'RStudio' ? h(SaveFilesHelpRStudio) : h(SaveFilesHelp),
              ]),
          ],
          [
            willDeletePersistentDisk(),
            () =>
              h(Fragment, [
                p([
                  'To reduce the size of the PD, the existing PD will be deleted and a new one will be created and attached to your virtual machine instance. This will ',
                  span({ style: { fontWeight: 600 } }, ['delete all files on the disk.']),
                ]),
                existingRuntime?.tool === 'RStudio' ? h(SaveFilesHelpRStudio) : h(SaveFilesHelp),
              ]),
          ],
          [
            willRequireDowntime(),
            () =>
              h(Fragment, [
                existingRuntime && existingRuntime.tool !== selectedImage?.toolLabel
                  ? p([
                      'By continuing, you will be changing the application of your cloud environment from ',
                      strong([existingRuntime.tool]),
                      ' to ',
                      desiredToolLabelPhrase,
                      '.',
                    ])
                  : undefined,
                p([
                  'This change will require temporarily shutting down your cloud environment. You will be unable to perform analysis for a few minutes.',
                ]),
                p(['Your existing data will be preserved during this update.']),
              ]),
          ]
        ),
      ]),
      div({ style: { display: 'flex', justifyContent: 'flex-end', marginTop: '1rem' } }, [renderActionButton()]),
    ]);
  };

  const renderMainForm = () => {
    const { runtime: existingRuntime, persistentDisk: existingPersistentDisk } = getExistingEnvironmentConfig();
    const renderTitleAndTagline = () => {
      return h(Fragment, [
        h(TitleBar, {
          id: titleId,
          style: { marginBottom: '0.5rem' },
          title: `${tool} Cloud Environment`,
          hideCloseButton: shouldHideCloseButton,
          onDismiss,
        }),
        div(['A cloud environment consists of application configuration, cloud compute and persistent disk(s).']),
      ]);
    };
    const renderBottomButtons = () => {
      return div({ style: { display: 'flex', marginTop: '2rem' } }, [
        (!!existingRuntime || !!existingPersistentDisk) &&
          h(
            ButtonOutline,
            {
              onClick: () => setViewMode('deleteEnvironment'),
              disabled: isLoadingCloudEnvironments,
            },
            [
              Utils.cond(
                [!!existingRuntime && !existingPersistentDisk, () => 'Delete Runtime'],
                [!existingRuntime && !!existingPersistentDisk, () => 'Delete Persistent Disk'],
                () => 'Delete Environment'
              ),
            ]
          ),
        div({ style: { flex: 1 } }),
        renderActionButton(),
      ]);
    };

    return h(Fragment, [
      div(
        {
          style: {
            padding: '1.5rem',
            borderBottom: `1px solid ${colors.dark(0.4)}`,
          },
        },
        [renderTitleAndTagline(), renderCostBreakdown()]
      ),
      div({ style: { padding: '1.5rem', overflowY: 'auto', flex: 'auto' } }, [
        renderApplicationConfigurationSection(),
        renderComputeProfileSection(existingRuntime),
        !!isPersistentDisk &&
          h(GcpPersistentDiskSection, {
            persistentDiskExists: !!existingPersistentDisk,
            persistentDiskSize: computeConfig.diskSize,
            persistentDiskType: pdTypeFromDiskType(computeConfig.diskType),
            onChangePersistentDiskSize: (value) => updateComputeConfig('diskSize', value),
            onChangePersistentDiskType: (value) => updateComputeConfig('diskType', value.value),
            updateComputeConfig,
            onClickAbout: () => {
              setViewMode('aboutPersistentDisk');
              Metrics().captureEvent(Events.aboutPersistentDiskView, { cloudPlatform: cloudProviderTypes.GCP });
            },
            cloudPlatform,
            tool,
          }),
        isGce(runtimeType) &&
          !isPersistentDisk &&
          div({ style: { ...computeStyles.whiteBoxContainer, marginTop: '1rem' } }, [
            div([
              "Time to upgrade your cloud environment. Terra's new persistent disk feature will safeguard your work and data.",
              h(
                Link,
                {
                  onClick: () => {
                    setViewMode('aboutPersistentDisk');
                    Metrics().captureEvent(Events.aboutPersistentDiskView, { cloudPlatform: cloudProviderTypes.GCP });
                  },
                },
                ['Learn more about the disks mounted to your cloud compute']
              ),
            ]),
            h(
              ButtonOutline,
              {
                style: { marginTop: '1rem' },
                tooltip:
                  'Upgrade your environment to use a persistent disk. This will require a one-time deletion of your current built-in disk, but after that your data will be stored and preserved on the persistent disk.',
                onClick: () => setUpgradeDiskSelected(true),
              },
              ['Upgrade']
            ),
          ]),
        renderBottomButtons(),
      ]),
    ]);
  };

  const renderPackages = () => {
    return div({ style: computeStyles.drawerContent }, [
      h(TitleBar, {
        id: titleId,
        style: computeStyles.titleBar,
        title: 'Installed packages',
        hideCloseButton: shouldHideCloseButton,
        onDismiss,
        onPrevious: () => setViewMode(undefined),
      }),
      h(GcpComputeImageSection, {
        'aria-label': 'Select Environment',
        onSelect: onSelectGcpComputeImageSection,
        tool,
        currentRuntime: { runtimeImages: currentRuntimeDetails?.runtimeImages },
      }),
      makeImageInfo({ margin: '1rem 0 0.5rem' }),
      selectedImage?.packages && h(ImageDepViewer, { packageLink: selectedImage.packages }),
    ]);
  };

  const renderSparkConsole = () => {
    const { namespace, name } = getWorkspaceObject();

    return div({ style: computeStyles.drawerContent }, [
      h(TitleBar, {
        id: titleId,
        title: 'Spark Console',
        style: { marginBottom: '0.5rem' },
        hideCloseButton: shouldHideCloseButton,
        onDismiss,
        onPrevious: () => setViewMode(undefined),
      }),
      p([
        `Some of the Spark cluster components such as Apache Hadoop and Apache Spark
         provide web interfaces. These interfaces can be used to manage and monitor cluster
         resources and facilities, such as the YARN resource manager, the Hadoop Distributed
         File System (HDFS), MapReduce, and Spark.`,
      ]),
      h(SparkInterface, { sparkInterface: sparkInterfaces.yarn, namespace, name, onDismiss }),
      h(SparkInterface, { sparkInterface: sparkInterfaces.appHistory, namespace, name, onDismiss }),
      h(SparkInterface, { sparkInterface: sparkInterfaces.sparkHistory, namespace, name, onDismiss }),
      h(SparkInterface, { sparkInterface: sparkInterfaces.jobHistory, namespace, name, onDismiss }),
    ]);
  };

  // Render functions -- end

  // Render
  return h(Fragment, [
    Utils.switchCase(
      viewMode,
      ['packages', renderPackages],
      [
        'aboutPersistentDisk',
        () =>
          h(AboutPersistentDiskView, {
            titleId,
            tool,
            onDismiss,
            onPrevious: () => setViewMode(undefined),
          }),
      ],
      ['sparkConsole', renderSparkConsole],
      ['customImageWarning', renderCustomImageWarning],
      ['environmentWarning', renderEnvironmentWarning],
      ['differentLocationWarning', renderDifferentLocationWarning],
      ['nonUSLocationWarning', renderNonUSLocationWarning],
      [
        'deleteEnvironment',
        () =>
          h(DeleteEnvironment, {
            id: titleId,
            runtimeConfig: currentRuntime && currentRuntime.runtimeConfig,
            persistentDiskId: currentPersistentDiskDetails?.id,
            persistentDiskCostDisplay: currentPersistentDiskDetails
              ? Utils.formatUSD(getPersistentDiskCostMonthly(formatDiskForCosts(), computeConfig.computeRegion))
              : 'N/A',
            deleteDiskSelected,
            setDeleteDiskSelected,
            renderActionButton,
            hideCloseButton: false,
            onDismiss,
            onPrevious: () => setViewMode(undefined),
            toolLabel: currentRuntime && currentRuntime.labels.tool,
          }),
      ],
      [Utils.DEFAULT, renderMainForm]
    ),
    loading && spinnerOverlay,
    showDebugPanel && renderDebugger(),
  ]);
};

export const GcpComputeModal = withModalDrawer({ width: 675, 'aria-labelledby': titleId })(GcpComputeModalBase);
