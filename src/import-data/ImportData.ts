import _ from 'lodash/fp';
import { Fragment, ReactNode, useState } from 'react';
import { div, h, h2 } from 'react-hyperscript-helpers';
import { TerraLengthyOperationOverlay } from 'src/branding/TerraLengthyOperationOverlay';
import { spinnerOverlay } from 'src/components/common';
import { Billing } from 'src/libs/ajax/billing/Billing';
import { FirecloudBucket } from 'src/libs/ajax/firecloud/FirecloudBucket';
import { Metrics } from 'src/libs/ajax/Metrics';
import { Workspaces } from 'src/libs/ajax/workspaces/Workspaces';
import colors from 'src/libs/colors';
import { withErrorReporting } from 'src/libs/error';
import Events, { extractWorkspaceDetails } from 'src/libs/events';
import * as Nav from 'src/libs/nav';
import { notify } from 'src/libs/notifications';
import { useOnMount } from 'src/libs/react-utils';
import { asyncImportJobStore, GCPAsyncImportJob } from 'src/libs/state';
import * as Utils from 'src/libs/utils';
import { notifyDataImportProgress } from 'src/workspace-data/import-jobs';
import { WorkspaceInfo } from 'src/workspaces/utils';

import { getImportSource } from './import-sources';
import {
  BagItImportRequest,
  EntitiesImportRequest,
  ImportRequest,
  PFBImportRequest,
  PFBManifestImportRequest,
  TDRSnapshotExportImportRequest,
  TemplateWorkspaceInfo,
} from './import-types';
import { ImportDataDestination } from './ImportDataDestination';
import { ImportDataOverview } from './ImportDataOverview';
import { useImportRequest } from './useImportRequest';

export interface ImportDataProps {
  importRequest: ImportRequest;
}

export const ImportData = (props: ImportDataProps): ReactNode => {
  const { importRequest } = props;
  const {
    query: { ad, format, wid, template },
  } = Nav.useRoute();
  const [templateWorkspaces, setTemplateWorkspaces] = useState<{ [key: string]: TemplateWorkspaceInfo[] }>();
  const [userHasBillingProjects, setUserHasBillingProjects] = useState(true);
  const [isImporting, setIsImporting] = useState(false);

  useOnMount(() => {
    const loadTemplateWorkspaces = _.flow(
      Utils.withBusyState(setIsImporting),
      withErrorReporting('Error loading initial data')
    )(async () => {
      const templates = await FirecloudBucket().getTemplateWorkspaces();
      setTemplateWorkspaces(templates);
      const projects = await Billing().listProjects();
      setUserHasBillingProjects(projects.length > 0);
    }) as () => Promise<void>;
    void loadTemplateWorkspaces();
  });

  /**
   * Start an import job for a PFB or a PFB manifest. A manifest is one job however many PFBs it lists, so both are
   * submitted, tracked and polled the same way. The request type is the Orchestration filetype.
   */
  const importPFB = async (importRequest: PFBImportRequest | PFBManifestImportRequest, workspace: WorkspaceInfo) => {
    const { namespace, name } = workspace;
    const { jobId } = await Workspaces()
      .workspace(namespace, name)
      .importJob(importRequest.url.toString(), importRequest.type, null);
    const newJob: GCPAsyncImportJob = {
      targetWorkspace: { namespace, name },
      jobId,
    };
    asyncImportJobStore.update(Utils.append(newJob));
    notifyDataImportProgress(jobId);
  };

  const importBagit = async (importRequest: BagItImportRequest, workspace: WorkspaceInfo) => {
    const { namespace, name } = workspace;
    await Workspaces().workspace(namespace, name).importBagit(importRequest.url.toString());
    notify('success', 'Data imported successfully.', { timeout: 3000 });
  };

  const importEntitiesJson = async (importRequest: EntitiesImportRequest, workspace: WorkspaceInfo) => {
    const { namespace, name } = workspace;
    await Workspaces().workspace(namespace, name).importJSON(importRequest.url.toString());
    notify('success', 'Data imported successfully.', { timeout: 3000 });
  };

  const importTdrExport = async (importRequest: TDRSnapshotExportImportRequest, workspace: WorkspaceInfo) => {
    const { namespace, name } = workspace;
    const { jobId } = await Workspaces()
      .workspace(namespace, name)
      .importJob(importRequest.manifestUrl.toString(), 'tdrexport', {
        tdrSyncPermissions: importRequest.syncPermissions,
      });
    asyncImportJobStore.update(Utils.append({ targetWorkspace: { namespace, name }, jobId }));
    notifyDataImportProgress(jobId);
  };

  const onImport = _.flow(
    Utils.withBusyState(setIsImporting),
    withErrorReporting('Import Error')
  )(async (workspace: WorkspaceInfo) => {
    switch (importRequest.type) {
      case 'pfb':
      case 'pfbmanifest':
        await importPFB(importRequest, workspace);
        break;
      case 'bagit':
        await importBagit(importRequest, workspace);
        break;
      case 'entities':
        await importEntitiesJson(importRequest, workspace);
        break;
      case 'tdr-snapshot-export':
        await importTdrExport(importRequest, workspace);
        break;
      default:
        // Use TypeScript to verify that this switch handles all possible values.
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const exhaustiveGuard: never = importRequest;
    }

    const { namespace, name } = workspace;
    void Metrics().captureEvent(Events.workspaceDataImport, {
      format,
      ...extractWorkspaceDetails(workspace),
      importSource: getImportSource(importRequest),
    });
    Nav.goToPath('workspace-data', { namespace, name });
  }) as () => Promise<void>;

  return h(Fragment, [
    h(ImportDataOverview, {
      importRequest,
    }),
    h(ImportDataDestination, {
      importRequest,
      initialSelectedWorkspaceId: wid,
      requiredAuthorizationDomain: ad,
      templateWorkspaces,
      template,
      userHasBillingProjects,
      onImport,
    }),
    isImporting && spinnerOverlay,
  ]);
};

interface PreparingImportMessageProps {
  message: string;
}

export const PreparingImportOverlay = (props: PreparingImportMessageProps) => {
  const { message } = props;
  return h(TerraLengthyOperationOverlay, {
    message,
    style: {
      backgroundColor: 'white',
      margin: '2rem auto',
      padding: '1rem',
      borderRadius: '0.5rem',
      border: '1px solid black',
    },
  });
};

/**
 * Validate the import request from the URL.
 */
export const ImportDataContainer = () => {
  const result = useImportRequest();

  if (result.status === 'Loading') {
    const message = result.message;
    return message ? h(PreparingImportOverlay, { message }) : spinnerOverlay;
  }

  if (result.status === 'Error') {
    return div(
      {
        style: {
          flexGrow: 1,
          padding: '1rem 1.25rem',
          border: `1px solid ${colors.warning(0.8)}`,
          borderRadius: '0.5rem',
          backgroundColor: colors.warning(0.15),
          fontWeight: 'bold',
        },
      },
      [
        h2(
          {
            style: {
              fontSize: 24,
              fontWeight: 600,
              color: colors.dark(),
              margin: '0 0 1rem 0',
            },
          },
          ['Invalid import request.']
        ),
        result.error.message,
      ]
    );
  }

  return h(ImportData, { importRequest: result.importRequest });
};
