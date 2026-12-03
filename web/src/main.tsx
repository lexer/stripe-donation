import { render } from 'solid-js/web';
import { ContributorsPage } from './contributors/contributors-page';
import { formatGreeting } from './greeting';

const root = document.getElementById('root');
if (!root) {
  throw new Error('Missing application root');
}

render(
  () =>
    window.location.pathname.replace(/\/$/, '') === '/contributors' ? (
      <ContributorsPage />
    ) : (
      <main>
        <h1>{formatGreeting('world')}</h1>
      </main>
    ),
  root,
);
