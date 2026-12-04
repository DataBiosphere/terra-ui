import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { h } from 'react-hyperscript-helpers';
import { Billing, BillingContract } from 'src/libs/ajax/billing/Billing';
import { BillingProject } from 'src/libs/ajax/billing/billing-models';
import { DataRepo, DataRepoContract, DataRepoSnapshotContract, Snapshot } from 'src/libs/ajax/DataRepo';
import { FirecloudBucket, FirecloudBucketAjaxContract } from 'src/libs/ajax/firecloud/FirecloudBucket';
import { Metrics, MetricsContract } from 'src/libs/ajax/Metrics';
import { SamResources, SamResourcesContract } from 'src/libs/ajax/SamResources';
import { WorkspaceContract, Workspaces, WorkspacesAjaxContract } from 'src/libs/ajax/workspaces/Workspaces';
import { goToPath, useRoute } from 'src/libs/nav';
import { asyncImportJobStore } from 'src/libs/state';
import { asMockedFn, MockedFn, partial, renderWithAppContexts as render, SelectHelper } from 'src/testing/test-utils';
import { defaultAzureWorkspace, defaultGoogleWorkspace } from 'src/testing/workspace-fixtures';
import { useWorkspaces } from 'src/workspaces/common/state/useWorkspaces';

import { ImportDataContainer } from './ImportData';
import { selectExistingWorkspacePrompt } from './ImportDataDestination';

type UserEvent = ReturnType<typeof userEvent.setup>;

type UseWorkspacesExports = typeof import('src/workspaces/common/state/useWorkspaces');
jest.mock('src/workspaces/common/state/useWorkspaces', (): UseWorkspacesExports => {
  return {
    ...jest.requireActual<UseWorkspacesExports>('src/workspaces/common/state/useWorkspaces'),
    useWorkspaces: jest.fn(),
  };
});

jest.mock('src/libs/ajax/billing/Billing');
jest.mock('src/libs/ajax/firecloud/FirecloudBucket');
jest.mock('src/libs/ajax/leonardo/Apps');
jest.mock('src/libs/ajax/Metrics');
jest.mock('src/libs/ajax/workspaces/Workspaces');
jest.mock('src/libs/ajax/DataRepo');
jest.mock('src/libs/ajax/SamResources');

type DataRepoExports = typeof import('src/libs/ajax/DataRepo');
jest.mock('src/libs/ajax/DataRepo', (): DataRepoExports => {
  return {
    ...jest.requireActual<DataRepoExports>('src/libs/ajax/DataRepo'),
    DataRepo: jest.fn(),
  };
});

type SamResourcesExports = typeof import('src/libs/ajax/SamResources');
jest.mock('src/libs/ajax/SamResources', (): SamResourcesExports => {
  return {
    ...jest.requireActual<SamResourcesExports>('src/libs/ajax/SamResources'),
    SamResources: jest.fn(),
  };
});

type FeaturePreviewExports = typeof import('src/libs/feature-previews');
jest.mock(
  'src/libs/feature-previews',
  (): FeaturePreviewExports => ({
    ...jest.requireActual('src/libs/feature-previews'),
    isFeaturePreviewEnabled: jest.fn().mockReturnValue(false),
  })
);

type NavExports = typeof import('src/libs/nav');
jest.mock('src/libs/nav', (): NavExports => {
  return {
    ...jest.requireActual<NavExports>('src/libs/nav'),
    goToPath: jest.fn(),
    useRoute: jest.fn(),
  };
});

type NotificationsExports = typeof import('src/libs/notifications');
jest.mock('src/libs/notifications', (): NotificationsExports => {
  return {
    ...jest.requireActual<NotificationsExports>('src/libs/notifications'),
    notify: jest.fn(),
  };
});

const googleSnapshotFixture: Snapshot = {
  id: '00001111-2222-3333-aaaa-bbbbccccdddd',
  name: 'test-snapshot',
  source: [
    {
      dataset: {
        id: '00001111-2222-3333-aaaa-bbbbccccdddd',
        name: 'test-dataset',
        secureMonitoringEnabled: false,
      },
    },
  ],
  cloudPlatform: 'gcp',
};

interface SetupOptions {
  queryParams: { [key: string]: unknown };
  validateImport?: WorkspacesAjaxContract['validateImport'];
}

const setup = async (opts: SetupOptions) => {
  const { queryParams, validateImport = jest.fn(async (url: string) => ({ url })) } = opts;

  asMockedFn(DataRepo).mockReturnValue(
    partial<DataRepoContract>({
      snapshot: (snapshotId: string) =>
        partial<DataRepoSnapshotContract>({
          details: jest.fn(async () => {
            if (snapshotId === googleSnapshotFixture.id) {
              return googleSnapshotFixture;
            }
            throw new Response('{"message":"Snapshot not found"}', { status: 404 });
          }),
        }),
    })
  );

  asMockedFn(SamResources).mockReturnValue(
    partial<SamResourcesContract>({
      getAuthDomains: jest.fn().mockResolvedValue([]),
    })
  );

  const importBagit: MockedFn<WorkspaceContract['importBagit']> = jest.fn();
  const importJob: MockedFn<WorkspaceContract['importJob']> = jest.fn(async (_url, _type, _options) => ({
    jobId: 'new-job',
  }));
  const importJSON: MockedFn<WorkspaceContract['importJSON']> = jest.fn();

  const getWorkspaceApi: WorkspacesAjaxContract['workspace'] = jest.fn((_namespace, _name) =>
    partial<WorkspaceContract>({
      importBagit,
      importJob,
      importJSON,
    })
  );

  asMockedFn(Billing).mockReturnValue(
    partial<BillingContract>({
      listProjects: jest.fn(async () => [partial<BillingProject>({})]),
    })
  );
  asMockedFn(FirecloudBucket).mockReturnValue(
    partial<FirecloudBucketAjaxContract>({
      getTemplateWorkspaces: jest.fn(async () => []),
    })
  );
  asMockedFn(Metrics).mockReturnValue(partial<MetricsContract>({ captureEvent: jest.fn() }));
  asMockedFn(Workspaces).mockReturnValue(
    partial<WorkspacesAjaxContract>({
      validateImport,
      workspace: getWorkspaceApi,
    })
  );

  asMockedFn(useRoute).mockReturnValue({
    query: queryParams,
  });

  render(h(ImportDataContainer));

  await waitFor(() => {
    expect(screen.queryByTestId('loading-spinner')).toBeNull();
    expect(screen.queryByText('Loading...')).toBeNull();
    expect(screen.queryByText('Checking your manifest.')).toBeNull();
  });

  return {
    getWorkspaceApi,
    importBagit,
    importJob,
    importJSON,
  };
};

const importIntoExistingWorkspace = async (user: UserEvent, workspaceName: string): Promise<void> => {
  const existingWorkspace = screen.getByText(selectExistingWorkspacePrompt, { exact: false });
  await user.click(existingWorkspace);

  const workspaceSelect = new SelectHelper(screen.getByLabelText('Select a workspace'), user);
  await workspaceSelect.selectOption(new RegExp(workspaceName));

  await user.click(screen.getByRole('button', { name: 'Import' }));
};

describe('ImportData', () => {
  beforeEach(() => {
    // Arrange
    asMockedFn(useWorkspaces).mockReturnValue({
      workspaces: [defaultAzureWorkspace, defaultGoogleWorkspace],
      loading: false,
      refresh: () => Promise.resolve(),
      status: 'Ready',
    });
  });

  describe('files', () => {
    describe('PFB files', () => {
      it('imports PFB files into GCP workspaces', async () => {
        // Arrange
        const user = userEvent.setup();

        const importUrl = 'https://example.com/path/to/file.pfb';
        const { getWorkspaceApi, importJob } = await setup({
          queryParams: {
            format: 'PFB',
            url: importUrl,
          },
        });

        // Act
        await importIntoExistingWorkspace(user, defaultGoogleWorkspace.workspace.name);

        // Assert
        expect(getWorkspaceApi).toHaveBeenCalledWith(
          defaultGoogleWorkspace.workspace.namespace,
          defaultGoogleWorkspace.workspace.name
        );

        expect(importJob).toHaveBeenCalledWith(importUrl, 'pfb', null);
      });
    });

    describe('PFB manifests', () => {
      const manifestUrl = 'https://example.com/path/to/manifest.json';

      it('validates the manifest before showing the workspace step', async () => {
        // Arrange
        const validateImport = jest.fn(async (url: string) => ({ url }));

        // Act
        await setup({ queryParams: { format: 'pfbManifest', url: manifestUrl }, validateImport });

        // Assert
        expect(validateImport).toHaveBeenCalledWith(manifestUrl, 'pfbmanifest');
        expect(screen.getByText(selectExistingWorkspacePrompt, { exact: false })).toBeInTheDocument();
      });

      it('shows the reason and no workspace step when the manifest is rejected', async () => {
        // Arrange
        const validateImport = jest.fn(async () => {
          throw new Response('{"message":"Manifest lists no PFB files"}', { status: 400 });
        });

        // Act
        await setup({ queryParams: { format: 'pfbmanifest', url: manifestUrl }, validateImport });

        // Assert
        expect(screen.getByText('Invalid import request.')).toBeInTheDocument();
        expect(
          screen.getByText('This manifest cannot be imported: Manifest lists no PFB files', { exact: false })
        ).toBeInTheDocument();
        expect(screen.queryByText(selectExistingWorkspacePrompt, { exact: false })).toBeNull();
      });

      it('submits one pfbmanifest import job and tracks it', async () => {
        // Arrange
        const user = userEvent.setup();
        asyncImportJobStore.set([]);
        const { getWorkspaceApi, importJob } = await setup({
          queryParams: { format: 'pfbmanifest', url: manifestUrl },
        });

        // Act
        await importIntoExistingWorkspace(user, defaultGoogleWorkspace.workspace.name);

        // Assert
        const { namespace, name } = defaultGoogleWorkspace.workspace;
        expect(getWorkspaceApi).toHaveBeenCalledWith(namespace, name);
        expect(importJob).toHaveBeenCalledTimes(1);
        expect(importJob).toHaveBeenCalledWith(manifestUrl, 'pfbmanifest', null);
        expect(asyncImportJobStore.get()).toEqual([{ targetWorkspace: { namespace, name }, jobId: 'new-job' }]);
        expect(goToPath).toHaveBeenCalledWith('workspace-data', { namespace, name });
      });
    });

    it('imports BagIt files when format is unspecified', async () => {
      // Arrange
      const user = userEvent.setup();

      const importUrl = 'https://example.com/path/to/file.bagit';
      const { getWorkspaceApi, importBagit } = await setup({
        queryParams: {
          url: importUrl,
        },
      });

      // Act
      await importIntoExistingWorkspace(user, defaultGoogleWorkspace.workspace.name);

      // Assert
      expect(getWorkspaceApi).toHaveBeenCalledWith(
        defaultGoogleWorkspace.workspace.namespace,
        defaultGoogleWorkspace.workspace.name
      );

      expect(importBagit).toHaveBeenCalledWith(importUrl);
    });

    it('imports Rawls entities JSON files', async () => {
      // Arrange
      const user = userEvent.setup();

      const importUrl = 'https://example.com/path/to/file.json';
      const { getWorkspaceApi, importJSON } = await setup({
        queryParams: {
          format: 'entitiesJson',
          url: importUrl,
        },
      });

      // Act
      await importIntoExistingWorkspace(user, defaultGoogleWorkspace.workspace.name);

      // Assert
      expect(getWorkspaceApi).toHaveBeenCalledWith(
        defaultGoogleWorkspace.workspace.namespace,
        defaultGoogleWorkspace.workspace.name
      );

      expect(importJSON).toHaveBeenCalledWith(importUrl);
    });
  });

  describe('TDR', () => {
    describe('snapshot exports', () => {
      const commonSnapshotExportQueryParams = {
        format: 'tdrexport',
        tdrmanifest: 'https://example.com/path/to/manifest.json',
        tdrSyncPermissions: 'true',
        url: 'https://data.terra.bio',
      };

      it('imports snapshot exports into Google workspaces', async () => {
        // Arrange
        const user = userEvent.setup();

        const queryParams = {
          ...commonSnapshotExportQueryParams,
          snapshotId: googleSnapshotFixture.id,
        };
        const { getWorkspaceApi, importJob } = await setup({ queryParams });

        // Act
        await importIntoExistingWorkspace(user, defaultGoogleWorkspace.workspace.name);

        // Assert
        expect(getWorkspaceApi).toHaveBeenCalledWith(
          defaultGoogleWorkspace.workspace.namespace,
          defaultGoogleWorkspace.workspace.name
        );

        expect(importJob).toHaveBeenCalledWith(queryParams.tdrmanifest, 'tdrexport', { tdrSyncPermissions: true });
      });
    });
  });

  it.each([
    { queryParams: { format: 'pfb' }, expectedErrorMessage: 'A URL is required' },
    {
      queryParams: { format: 'tdrexport' },
      expectedErrorMessage: 'A snapshot ID is required',
    },
  ] as { queryParams: Record<string, any>; expectedErrorMessage: string }[])(
    'renders an error message for invalid import requests',
    async ({ queryParams, expectedErrorMessage }) => {
      // Act
      await setup({ queryParams });

      // Assert
      screen.getByText('Invalid import request.');
      screen.getByText(expectedErrorMessage);
    }
  );
});
