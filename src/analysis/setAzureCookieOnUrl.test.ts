import { render } from '@testing-library/react';
import { h } from 'react-hyperscript-helpers';
import { PeriodicAzureCookieSetter, setAzureCookieOnUrl } from 'src/analysis/runtime-common-components';
import { azureCookieReadyStore } from 'src/libs/state';

const mockSetAzureCookie = jest.fn();

jest.mock('src/libs/ajax/leonardo/Runtimes', () => {
  return {
    ...jest.requireActual('src/libs/ajax/leonardo/Runtimes'),
    Runtimes: () => ({
      azureProxy: () => ({
        setAzureCookie: mockSetAzureCookie,
      }),
    }),
  };
});

describe('setAzureCookieOnUrl', () => {
  it('sets cookie at "readyForRuntime"', async () => {
    // Arrange
    azureCookieReadyStore.reset();
    const url = 'https://app.terra.bio/#workspaces';

    // Act
    await setAzureCookieOnUrl(null, url);

    // Assert
    expect(mockSetAzureCookie).toHaveBeenCalled();
    expect(azureCookieReadyStore.get().readyForRuntime).toBe(true);
  });

  it('should call setAzureCookieOnUrl on cookie setter render', () => {
    // Arrange
    render(h(PeriodicAzureCookieSetter));

    // Assert
    expect(mockSetAzureCookie).toHaveBeenCalled();
  });
});
