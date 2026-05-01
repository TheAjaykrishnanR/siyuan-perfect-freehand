import { Plugin, Protyle, fetchPost } from "siyuan";
import "./index.scss";

export default class PerfectFreehandPlugin extends Plugin {
    private boundHandleMessage: (event: MessageEvent) => void;
    private lastSavedState = new Map<string, string>();

    onload() {
        console.log("[Perfect Freehand] Plugin loading...");
        this.addIcons(`<symbol id="iconPerfectFreehand" viewBox="0 0 32 32">
            <path d="M26 2L24 4L28 8L30 6L26 2Z M22 6L2 26L2 30L6 30L26 10L22 6Z" fill="currentColor"></path>
        </symbol>`);

        this.protyleSlash = [{
            filter: ["perfect-freehand", "drawing", "handwriting", "mwhz"],
            html: `<div class="b3-list-item__first"><span class="b3-list-item__text">${this.i18n.insertFreehand || "Insert Freehand"}</span><span class="b3-list-item__meta">✍️</span></div>`,
            id: "perfect-freehand-slash",
            callback: (protyle: Protyle) => {
                console.log("[Perfect Freehand] Slash command triggered");
                // Mimic the exact insertion pattern from siyuan-desmos-graphing
                protyle.insert(`<iframe src="/plugins/${this.name}/app.html" style="width: 100%; height: 400px; border: 1px solid var(--b3-theme-border);" data-subtype="iframe"></iframe>`, true);
            }
        }];

        this.boundHandleMessage = this.handleMessage.bind(this);
        window.addEventListener('message', this.boundHandleMessage);
        
        console.log("[Perfect Freehand] Plugin loaded");
    }

    onunload() {
        console.log("[Perfect Freehand] Plugin unloading...");
        window.removeEventListener('message', this.boundHandleMessage);
    }

    private handleMessage(event: MessageEvent) {
        if (!event.data || typeof event.data !== 'object') return;

        if (event.data.type === 'perfect-freehand-ready') {
            const iframes = document.querySelectorAll('iframe');
            for (const iframe of Array.from(iframes)) {
                if (iframe.contentWindow === event.source) {
                    const blockElement = this.findBlockElement(iframe);
                    if (blockElement) {
                        const blockId = blockElement.getAttribute('data-node-id');
                        const stateStr = blockElement.getAttribute('custom-perfect-freehand');
                        if (stateStr) {
                            try {
                                const decoded = decodeURIComponent(stateStr);
                                iframe.contentWindow.postMessage({ type: 'perfect-freehand-init', state: decoded }, '*');
                                if (blockId) this.lastSavedState.set(blockId, decoded);
                            } catch (e) {
                                console.error('[Perfect Freehand] Failed to restore state', e);
                            }
                        }
                    }
                    break;
                }
            }
        } else if (event.data.type === 'perfect-freehand-save') {
            const iframes = document.querySelectorAll('iframe');
            for (const iframe of Array.from(iframes)) {
                if (iframe.contentWindow === event.source) {
                    const blockElement = this.findBlockElement(iframe);
                    if (blockElement) {
                        const blockId = blockElement.getAttribute('data-node-id');
                        if (!blockId) continue;

                        const newStateStr = event.data.state;
                        const savedStateStr = blockElement.getAttribute('custom-perfect-freehand');
                        const currentSaved = savedStateStr ? decodeURIComponent(savedStateStr) : (this.lastSavedState.get(blockId) || "");

                        if (currentSaved !== newStateStr) {
                            this.lastSavedState.set(blockId, newStateStr);
                            const encoded = encodeURIComponent(newStateStr);

                            // Update local DOM so it's available immediately
                            // COMMENTED OUT TO PREVENT FLICKERING/RELOAD: blockElement.setAttribute('custom-perfect-freehand', encoded);

                            // Persist to SiYuan
                            fetchPost("/api/attr/setBlockAttrs", {
                                id: blockId,
                                attrs: {
                                    "custom-perfect-freehand": encoded
                                }
                            });
                        }
                    }
                    break;
                }
            }
        }
    }

    private findBlockElement(element: HTMLElement): HTMLElement | null {
        let parent: HTMLElement | null = element;
        while (parent && parent !== document.body) {
            if (parent.hasAttribute('data-node-id')) {
                return parent;
            }
            parent = parent.parentElement;
        }
        return null;
    }
}
