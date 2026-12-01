import {
  appToolLabels,
  getToolsToDisplayForCloudProvider,
  isToolHidden,
  runtimeToolLabels,
} from 'src/analysis/utils/tool-utils';
import { cloudProviderTypes } from 'src/workspaces/utils';

describe('isToolHidden', () => {
  it.each([
    { toolLabel: appToolLabels.CROMWELL, cloudProvider: cloudProviderTypes.GCP, expected: true },
    { toolLabel: appToolLabels.CROMWELL, cloudProvider: cloudProviderTypes.AZURE, expected: true },
    { toolLabel: appToolLabels.GALAXY, cloudProvider: cloudProviderTypes.GCP, expected: false },
    { toolLabel: runtimeToolLabels.Jupyter, cloudProvider: cloudProviderTypes.GCP, expected: false },
  ])('returns $expected for $toolLabel on $cloudProvider', ({ toolLabel, cloudProvider, expected }) => {
    expect(isToolHidden(toolLabel, cloudProvider)).toBe(expected);
  });
});

describe('getToolsToDisplayForCloudProvider', () => {
  it('shows only Jupyter, RStudio and Galaxy on GCP', () => {
    expect(getToolsToDisplayForCloudProvider(cloudProviderTypes.GCP).map(({ label }) => label)).toEqual([
      runtimeToolLabels.Jupyter,
      runtimeToolLabels.RStudio,
      appToolLabels.GALAXY,
    ]);
  });

  it('shows only JupyterLab on Azure', () => {
    expect(getToolsToDisplayForCloudProvider(cloudProviderTypes.AZURE).map(({ label }) => label)).toEqual([
      runtimeToolLabels.JupyterLab,
    ]);
  });
});
