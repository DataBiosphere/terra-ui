import { cromwellLinkProps } from 'src/workflows-app/utils/app-utils';

describe('cromwellLinkProps', () => {
  const app = {
    proxyUrls: {
      'cromwell-service': 'http://cromwell-service.mock',
    },
  };

  it('links to the Cromwell service in a new tab', () => {
    expect(cromwellLinkProps({ app })).toEqual({
      href: 'http://cromwell-service.mock',
      rel: 'noopener',
      target: '_blank',
    });
  });
});
