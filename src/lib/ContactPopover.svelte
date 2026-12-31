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
    if (!trigger) {
      return;
    }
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

  function setExpanded(button: HTMLButtonElement, expanded: boolean) {
    button.setAttribute("aria-expanded", String(expanded));
    button.part.toggle("site-contact-open", expanded);
  }

  function close(restoreFocus = false) {
    panel.hidePopover();
    if (trigger) {
      setExpanded(trigger, false);
      if (restoreFocus && trigger.isConnected) {
        trigger.focus({ preventScroll: true });
      }
    }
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
    if (trigger) {
      setExpanded(trigger, false);
    }
    trigger = button;
    name = siteName;
    contact = details;
    status = "";
    await tick();
    if (trigger !== button || !button.isConnected) {
      return;
    }
    panel.showPopover({ source: button });
    setExpanded(button, true);
    position();
    closeButton.focus({ preventScroll: true });
  }

  function dismissOutside(event: PointerEvent) {
    if (!trigger) {
      return;
    }
    const path = event.composedPath();
    if (!path.includes(panel) && !path.includes(trigger)) {
      close();
    }
  }

  function dismissOnEscape(event: KeyboardEvent) {
    if (trigger && event.key === "Escape") {
      event.preventDefault();
      close(true);
    }
  }

  async function copy() {
    const current = contact;
    if (!current) {
      return;
    }
    try {
      await navigator.clipboard.writeText(`${name}\n${current.clipboardText}`);
      if (current === contact) {
        status = "Copied";
      }
    } catch {
      if (current === contact) {
        status = "Select the details above and copy manually.";
      }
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
      onclick={() => close(true)}
    >
      ×
    </button>
  </div>
  {#if contact?.address}
    <p>{contact.address}</p>
  {/if}
  {#if contact?.email}
    <a href={contact.mailto} rel="external">{contact.email}</a>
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
    background: var(--white);
    color: var(--dark-gray);
    border: 1px solid var(--light-gray);
    border-radius: 10px;
    box-shadow: 0 6px 26px #002d8030;
    font-size: var(--font-size-m);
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
    border-radius: var(--border-radius-small);
  }
  .heading button {
    background: transparent;
    color: inherit;
    font-size: var(--font-size-xl);
  }
  p {
    white-space: pre-line;
    margin: 0 0 var(--gap-xs);
  }
  a[href] {
    color: var(--blue);
    text-decoration: underline;
  }
  .actions {
    margin-top: var(--gap-s);
    flex-wrap: wrap;
    font-size: var(--font-size-s);
  }
  .actions button {
    background: var(--blue);
    padding: 9px 14px;
    color: var(--white);
  }
</style>
