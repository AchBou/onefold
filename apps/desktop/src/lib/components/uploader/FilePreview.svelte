<script lang="ts">
  import { convertFileSrc } from "@tauri-apps/api/core";
  import { canShowAsImage, getFileExt, getIconForFile, isVideoFile } from "$lib/uploader/fileInfo.js";
  import { lazyVideoFrame, previews } from "$lib/uploader/previews.svelte.js";

  // A small square picture of a local file, picking the best thing available:
  //
  //   photo                 -> the file itself
  //   video with a frame    -> the frame made by ffmpeg
  //   video, frame pending  -> an icon that asks for a frame once it is on screen
  //   anything else         -> an icon (hover shows why there is no picture)

  let {
    file,
    size = 72
  }: {
    file: { name: string; path: string; modifiedAt?: number };
    /** Width and height in pixels. */
    size?: number;
  } = $props();

  const showImage = $derived(canShowAsImage(file.name) && !previews.failedImages[file.path]);
  const isVideo = $derived(isVideoFile(file.name));
  const videoFrame = $derived(previews.videoFrames[file.path]);
  const videoFailure = $derived(previews.videoFailures[file.path]);
</script>

{#if showImage}
  <img
    class="preview"
    style:--size="{size}px"
    src={convertFileSrc(file.path)}
    alt=""
    loading="lazy"
    decoding="async"
    onerror={() => previews.failedImages[file.path] = true}
  />
{:else if isVideo && videoFrame}
  <img class="preview" style:--size="{size}px" src={videoFrame} alt="" decoding="async" />
{:else if isVideo && !videoFailure}
  <span class="preview icon" style:--size="{size}px" use:lazyVideoFrame={file} title="Loading a frame…">{getIconForFile(file.name)}</span>
{:else}
  <span class="preview icon" style:--size="{size}px" title={videoFailure || getFileExt(file.name).toUpperCase()}>{getIconForFile(file.name)}</span>
{/if}

<style>
  .preview {
    display: block;
    width: var(--size);
    height: var(--size);
    border-radius: 6px;
    object-fit: cover;
    background: var(--border);
  }

  .icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 1.5rem;
  }
</style>
