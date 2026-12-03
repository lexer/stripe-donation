import { createResource, ErrorBoundary, For, Show, Suspense } from 'solid-js';
import type { ContributorDto } from '../../../shared/contributors';

async function fetchContributors(): Promise<ContributorDto[]> {
  const response = await fetch('/api/contributors');
  if (!response.ok) {
    throw new Error('Could not load contributors');
  }
  return response.json();
}

export function ContributorsPage() {
  const [contributors] = createResource(fetchContributors);

  return (
    <main>
      <h1>Contributors</h1>
      <ErrorBoundary
        fallback={<p role="alert">Could not load contributors.</p>}
      >
        <Suspense fallback={<p>Loading contributors…</p>}>
          <Show
            when={contributors()?.length}
            fallback={<p>No contributors yet.</p>}
          >
            <ul>
              <For each={contributors()}>
                {(contributor) => <li>{contributor.displayName}</li>}
              </For>
            </ul>
          </Show>
        </Suspense>
      </ErrorBoundary>
    </main>
  );
}
