import * as Utils from 'src/libs/utils';

export const cromwellLinkProps = ({ app }) => {
  return {
    href: app?.proxyUrls['cromwell-service'],
    ...Utils.newTabLinkPropsWithReferrer, // opens link in new tab
  };
};
