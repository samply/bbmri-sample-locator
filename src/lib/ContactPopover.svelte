<script lang="ts">
  import { tick } from "svelte";
  import type { FormattedContact } from "./directoryBiobankNames";

  let panel: HTMLDivElement;
  let closeButton: HTMLButtonElement;
  let trigger: HTMLButtonElement | undefined;
  let name = $state("");
  let contact = $state<FormattedContact>();
  let status = $state("");

  export function position() {
    if (!trigger) return;
    if (!trigger.isConnected) {
      close();
      return;
    }
    const rect = trigger.getBoundingClientRect();
    const left = Math.min(rect.left, innerWidth - panel.offsetWidth - 12);
    const below = rect.bottom + 6;
    const top =
      below + panel.offsetHeight <= innerHeight - 12
        ? below
        : rect.top - panel.offsetHeight - 6;
    panel.style.left = `${Math.max(12, left)}px`;
    panel.style.top = `${Math.max(12, top)}px`;
  }

  function close() {
    panel.hidePopover();
    trigger?.setAttribute("aria-expanded", "false");
    trigger = undefined;
  }

  export async function open(
    button: HTMLButtonElement,
    siteName: string,
    details: FormattedContact,
  ) {
    if (trigger === button && panel.matches(":popover-open")) {
      close();
      return;
    }
    trigger?.setAttribute("aria-expanded", "false");
    trigger = button;
    name = siteName;
    contact = details;
    status = "";
    await tick();
    if (trigger !== button || !button.isConnected) return;
    panel.showPopover({ source: button });
    button.setAttribute("aria-expanded", "true");
    position();
    closeButton.focus({ preventScroll: true });
  }

  function dismissOutside(event: PointerEvent) {
    if (!trigger) return;
    const path = event.composedPath();
    if (!path.includes(panel) && !path.includes(trigger)) close();
  }

  function dismissOnEscape(event: KeyboardEvent) {
    if (trigger && event.key === "Escape") {
      event.preventDefault();
      close();
    }
  }

  async function copy() {
    const current = contact;
    if (!current) return;
    try {
      await navigator.clipboard.writeText(`${name}\n${current.clipboardText}`);
      if (current === contact) status = "Copied";
    } catch {
      if (current === contact)
        status = "Select the details above and copy manually.";
    }
  }
</script>

<svelte:window
  onresize={position}
  onscrollcapture={position}
  onpointerdowncapture={dismissOutside}
  onkeydown={dismissOnEscape}
/>
<div
  bind:this={panel}
  popover="manual"
  role="dialog"
  aria-labelledby="contact-title"
>
  <div class="heading">
    <strong id="contact-title">{name}</strong>
    <button
      bind:this={closeButton}
      aria-label="Close contact details"
      onclick={close}
    >
      ×
    </button>
  </div>
  {#if contact?.address}
    <p>{contact.address}</p>
  {/if}
  {#if contact?.email}
    {#if contact.mailto}
      <a href={contact.mailto}>{contact.email}</a>
    {:else}
      <span>{contact.email}</span>
    {/if}
  {/if}
  <div class="actions">
    <button onclick={copy}>Copy contact details</button>
    <span role="status">{status}</span>
  </div>
</div>

<style>
  [popover] {
    position: fixed;
    inset: auto;
    margin: 0;
    box-sizing: border-box;
    width: min(340px, 100vw - 24px);
    max-height: calc(100dvh - 24px);
    overflow: auto;
    overflow-wrap: anywhere;
    padding: 18px;
    background: white;
    color: var(--dark-gray);
    border: 1px solid var(--light-gray);
    border-radius: 10px;
    box-shadow: 0 6px 26px #002d8030;
    font-size: 16px;
    line-height: 1.45;
    user-select: text;
  }
  .heading,
  .actions {
    display: flex;
    align-items: center;
    gap: 12px;
    color: var(--blue);
  }
  .heading {
    justify-content: space-between;
    margin-bottom: 12px;
  }
  button {
    cursor: pointer;
    border: 0;
    border-radius: 5px;
  }
  .heading button {
    background: transparent;
    color: inherit;
    font-size: 24px;
  }
  p {
    white-space: pre-line;
    margin: 0 0 10px;
  }
  a {
    color: var(--blue);
    text-decoration: underline;
  }
  .actions {
    margin-top: 16px;
    flex-wrap: wrap;
    font-size: 14px;
  }
  .actions button {
    background: var(--blue);
    padding: 9px 14px;
    color: white;
  }
</style>
