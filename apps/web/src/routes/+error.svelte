<script>
    // SvelteKit passes the error through page state, not props.
    import { page } from '$app/state';

    const status = $derived(page.status);
    const isMissingRoute = $derived(status === 404);
    const title = $derived(isMissingRoute ? 'Page not found' : 'Something went wrong');
    const message = $derived(isMissingRoute
        ? 'This route does not exist, or the link is outdated.'
        : (page.error?.message || 'The app hit an unexpected error while loading this page.'));
</script>

<div class="error-page">
    <div class="error-card">
        <p class="status">{status}</p>
        <h2>{title}</h2>
        <p class="message">{message}</p>

        <div class="actions">
            <a class="button primary" href="/browse">Browse</a>
            <a class="button" href="/random">Random</a>
        </div>
    </div>
</div>

<style>
    .error-page {
        min-height: calc(100vh - 200px);
        display: grid;
        place-items: center;
        padding: 32px 0;
    }

    .error-card {
        width: min(560px, 100%);
        box-sizing: border-box;
        padding: 36px 28px;
        border: 1px solid var(--border);
        border-radius: var(--radius-lg);
        background: var(--surface);
        text-align: center;
    }

    .status {
        margin: 0 0 8px;
        color: var(--text-muted);
        font-size: 0.85rem;
        font-weight: 600;
        letter-spacing: 0.08em;
    }

    h2 {
        margin: 0 0 10px;
        font-size: clamp(1.6rem, 4vw, 2.2rem);
    }

    .message {
        margin: 0 auto;
        max-width: 30rem;
        color: var(--text-muted);
    }

    .actions {
        display: flex;
        justify-content: center;
        flex-wrap: wrap;
        gap: 10px;
        margin-top: 24px;
    }

    @media (max-width: 640px) {
        .error-card {
            padding: 28px 20px;
        }

        .actions :global(.button) {
            flex: 1;
        }
    }
</style>
