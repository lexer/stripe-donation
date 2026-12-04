import { render } from 'solid-js/web';
import { ContributorsPage } from './contributors/contributors-page';
import { DonationPage } from './donations/ui/donation-page';

const root = document.getElementById('root');
if (!root) {
  throw new Error('Missing application root');
}

render(
  () =>
    window.location.pathname.replace(/\/$/, '') === '/contributors' ? (
      <ContributorsPage />
    ) : (
      <DonationPage />
    ),
  root,
);
