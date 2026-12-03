import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { h } from 'react-hyperscript-helpers';
import { AppAjaxContract, Apps, AppsAjaxContract } from 'src/libs/ajax/leonardo/Apps';
import { Metrics, MetricsContract } from 'src/libs/ajax/Metrics';
import { asMockedFn, partial, renderWithAppContexts as render } from 'src/testing/test-utils';
import { defaultGoogleWorkspace } from 'src/testing/workspace-fixtures';

import { appToolLabels } from '../utils/tool-utils';
import { CromwellModal } from './CromwellModal';

const onSuccess = jest.fn();

const defaultAppsImpl: AppsAjaxContract = {
  list: jest.fn(),
  listWithoutProject: jest.fn(),
  app: jest.fn(),
};

const defaultCromwellProps = {
  onDismiss: () => {},
  onError: () => {},
  onSuccess,
  apps: [],
  appDataDisks: [],
  workspace: defaultGoogleWorkspace,
  isOpen: true,
  onExited: () => {},
};

jest.mock('src/libs/ajax/leonardo/Apps');
jest.mock('src/libs/ajax/Metrics');

type FeaturePrev = typeof import('src/libs/feature-previews');
jest.mock(
  'src/libs/feature-previews',
  (): FeaturePrev => ({
    ...jest.requireActual('src/libs/feature-previews'),
    isFeaturePreviewEnabled: jest.fn(),
  })
);

function mockCreateApp() {
  const createFunc = jest.fn();
  const appFunc = jest.fn(() => partial<AppAjaxContract>({ create: createFunc }));
  asMockedFn(Apps).mockImplementation(
    (): AppsAjaxContract => ({
      ...defaultAppsImpl,
      app: appFunc,
    })
  );
  asMockedFn(Metrics).mockImplementation(() => partial<MetricsContract>({ captureEvent: jest.fn() }));
  return { appFunc, createFunc };
}

describe('CromwellModal', () => {
  it('Renders correctly by default', () => {
    // Act
    render(h(CromwellModal, defaultCromwellProps));
    // Assert
    screen.getByText('Cromwell Cloud Environment');
    screen.getByText('Create');
  });

  it('Creates a Cromwell app in the Google project', async () => {
    // Arrange
    const user = userEvent.setup();
    const { appFunc, createFunc } = mockCreateApp();

    // Act
    render(h(CromwellModal, defaultCromwellProps));

    const createButton = screen.getByText('Create');
    await user.click(createButton);

    // Assert
    expect(appFunc).toHaveBeenCalledWith(defaultGoogleWorkspace.workspace.googleProject, expect.anything());
    expect(createFunc).toHaveBeenCalledWith(
      expect.objectContaining({
        appType: appToolLabels.CROMWELL,
        namespace: defaultGoogleWorkspace.workspace.namespace,
        workspaceName: defaultGoogleWorkspace.workspace.name,
      })
    );
    expect(onSuccess).toHaveBeenCalled();
  });
});
