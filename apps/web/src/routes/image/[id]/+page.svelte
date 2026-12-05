<script>
    import { onMount } from 'svelte';
    import { goto } from '$app/navigation';
    import MediaViewer from '../../../components/MediaViewer.svelte';
    import { USE_MOCK_GALLERY, buildApiUrl } from '$lib/config/publicEnv.js';
    import { getMockItemById } from '$lib/mocks/gallery.js';
    import { normalizeImageItem } from '$lib/models/image.js';

    // An item opened from a link or a reload. Opening from Browse shows the same viewer over the
    // grid instead; closing here goes to Browse with the filter from this URL.
    /** @type {import('$lib/models/image.js').ImageItem | null} */
    let item = $state(null);
    let isLoading = $state(true);
    let error = $state(null);

    function currentId() {
        const segments = window.location.pathname.split('/');
        return decodeURIComponent(segments[segments.length - 1] || '');
    }

    async function loadItem() {
        isLoading = true;
        error = null;
        item = null;
        const id = currentId();
        try {
            if (!id) throw Object.assign(new Error('Missing id'), { status: 404 });

            const payload = USE_MOCK_GALLERY
                ? getMockItemById(id)
                : await (async () => {
                    const response = await fetch(buildApiUrl(`/${id}`));
                    if (!response.ok) throw Object.assign(new Error(`HTTP error ${response.status}`), { status: response.status });
                    return response.json();
                })();

            item = normalizeImageItem(payload ? { ext: 'jpeg', ...payload } : null);
            if (!item) throw Object.assign(new Error('Not found'), { status: 404 });
        } catch (e) {
            console.error(e);
            error = e?.status === 404
                ? 'This item is not in the vault. It may have been deleted.'
                : 'This item could not be loaded. Try again in a moment.';
        } finally {
            isLoading = false;
        }
    }

    function close() {
        goto(`/browse${window.location.search}`);
    }

    onMount(loadItem);
</script>

{#if item}
    <MediaViewer {item} onClose={close} />
{:else}
    <div class="dark">
        {#if isLoading}
            <div class="spinner on-stage"></div>
        {:else}
            <p>{error}</p>
            <div class="actions">
                <button type="button" class="button on-stage" onclick={loadItem}>Try again</button>
                <a class="button on-stage" href="/browse">Browse</a>
            </div>
        {/if}
    </div>
{/if}

<style>
    /* Loading or failing to load: the same dark stage the viewer uses. */
    .dark {
        position: fixed;
        inset: 0;
        z-index: 100;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 16px;
        padding: 24px;
        background: var(--stage);
        color: #d1d5db;
        text-align: center;
    }

    p {
        margin: 0;
    }

    .actions {
        display: flex;
        gap: 10px;
    }
</style>
