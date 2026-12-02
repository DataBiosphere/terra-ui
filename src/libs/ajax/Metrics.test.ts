import { fetchBard } from 'src/libs/ajax/fetch/fetchBard';
import { Metrics } from 'src/libs/ajax/Metrics';
import { AppConfigSettings, getConfig } from 'src/libs/config';
import Events from 'src/libs/events';
import { authStore } from 'src/libs/state';
import { asMockedFn, partial } from 'src/testing/test-utils';

jest.mock('src/libs/ajax/fetch/fetchBard', () => ({ fetchBard: jest.fn() }));

type AuthExports = typeof import('src/auth/auth');
jest.mock('src/auth/auth', (): Partial<AuthExports> => ({ ensureAuthSettled: jest.fn() }));

jest.mock('src/libs/config', () => ({
  ...jest.requireActual('src/libs/config'),
  // A default, because other modules read the config when they load
  getConfig: jest.fn().mockReturnValue({}),
}));

type NavExports = typeof import('src/libs/nav');
jest.mock(
  'src/libs/nav',
  (): NavExports => ({
    ...jest.requireActual<NavExports>('src/libs/nav'),
    getCurrentRoute: jest.fn().mockReturnValue({ name: 'root' }),
  })
);

describe('Metrics', () => {
  beforeEach(() => {
    asMockedFn(getConfig).mockReturnValue(
      partial<AppConfigSettings>({ buildTimestamp: 0, gitRevision: 'abc123', terraDeploymentEnv: 'dev' })
    );
    asMockedFn(fetchBard).mockResolvedValue(new Response());
    authStore.update((state) => ({ ...state, signInStatus: 'signedOut' }));
  });

  it('sends events to Bard with keepalive, so a click that navigates away is still recorded', async () => {
    await Metrics().captureEvent(Events.broadOnManifoldSignIn, { source: 'handoffPage' });

    expect(fetchBard).toHaveBeenCalledTimes(1);
    const [path, options] = asMockedFn(fetchBard).mock.calls[0];
    expect(path).toBe('api/event');
    expect(options).toMatchObject({ method: 'POST', keepalive: true });
    expect(JSON.parse(options.body)).toMatchObject({
      event: Events.broadOnManifoldSignIn,
      properties: { source: 'handoffPage', appPath: 'root', env: 'dev' },
    });
  });
});
