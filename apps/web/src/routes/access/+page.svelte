<script>
    import { onMount } from 'svelte';

    let next = $state('/');
    let hasError = $state(false);
    let isLocked = $state(false);
    let isUnavailable = $state(false);

    onMount(() => {
        const params = new URLSearchParams(window.location.search);
        const explicitNext = params.get('next');
        const currentPath = window.location.pathname + window.location.search;

        if (explicitNext && explicitNext.startsWith('/') && !explicitNext.startsWith('//')) {
            next = explicitNext;
        } else if (window.location.pathname !== '/access') {
            next = currentPath;
        }

        hasError = params.has('error');
        isLocked = params.has('locked');
        isUnavailable = params.has('unavailable');
    });
</script>

<svelte:head>
    <title>Access | Onefold</title>
</svelte:head>

<main class="access-shell">
    <section class="access-card">
        <img class="logo" src="/brand/onefold.svg" alt="" width="56" height="56" />
        <h1>Unlock your vault</h1>
        <p>Enter your passphrase to see your photos.</p>

        <form method="post" action="/auth/session" class="access-form">
            <input type="hidden" name="next" value={next} />

            <label for="code">Passphrase</label>
            <input
                id="code"
                name="code"
                type="password"
                autocomplete="current-password"
                required
            />

            {#if isLocked}
                <p class="error">Too many attempts. Try again later.</p>
            {:else if isUnavailable}
                <p class="error">Login is temporarily unavailable. Try again in a moment.</p>
            {:else if hasError}
                <p class="error">That code did not work.</p>
            {/if}

            <button class="button primary" type="submit">Unlock</button>
        </form>
    </section>
</main>

<style>
    .access-shell {
        min-height: calc(100vh - 160px);
        display: grid;
        place-items: center;
        padding: 24px 0;
    }

    .access-card {
        box-sizing: border-box;
        width: min(400px, 100%);
        padding: 28px 24px;
        border: 1px solid var(--border);
        border-radius: var(--radius-lg);
        background: var(--surface);
        text-align: center;
    }

    .logo {
        display: block;
        margin: 0 auto 12px;
    }

    h1 {
        margin: 0 0 6px;
        font-size: 1.5rem;
    }

    p {
        margin: 0 0 22px;
        color: var(--text-muted);
    }

    .access-form {
        display: grid;
        gap: 10px;
        text-align: left;
    }

    label {
        font-size: 0.9rem;
        font-weight: 600;
    }

    input {
        box-sizing: border-box;
        width: 100%;
        min-height: 44px;
        padding: 10px 12px;
        border: 1px solid var(--border-strong);
        border-radius: var(--radius-sm);
        background: var(--surface-muted);
        color: var(--text);
    }

    input:focus {
        outline: 2px solid var(--primary);
        outline-offset: 1px;
    }

    .access-form .button {
        width: 100%;
        min-height: 44px;
        margin-top: 4px;
    }

    .error {
        margin: 0;
        padding: 8px 10px;
        border-radius: var(--radius-sm);
        background: var(--danger-bg);
        color: var(--danger);
        font-size: 0.9rem;
    }
</style>
