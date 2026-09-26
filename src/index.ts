import { Plugin, Protyle, fetchPost, Setting, Dialog, showMessage } from "siyuan";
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
        
        const agentInboxInput = document.createElement("input");
        agentInboxInput.className = "b3-text-field fn__flex-center";
        agentInboxInput.placeholder = "e.g., 20240317202444-5txwumu";
        
        this.setting = new Setting({
            confirmCallback: () => {
                this.saveData("settings.json", {
                    agentInboxDocId: agentInboxInput.value
                });
            }
        });
        
        this.setting.addItem({
            title: this.i18n.agentInboxDocIdTitle || "AI Agent Inbox Document ID (Optional)",
            description: this.i18n.agentInboxDocIdDesc || "Leave empty to insert images directly below the handwriting block.",
            createActionElement: () => {
                return agentInboxInput;
            }
        });
        
        console.log("[Perfect Freehand] Plugin loaded");
    }

    async onLayoutReady() {
        const data = await this.loadData("settings.json");
        if (data && data.agentInboxDocId) {
            const inputs = this.setting.elements;
            (inputs[0].querySelectorAll('input')[0] as HTMLInputElement).value = data.agentInboxDocId;
        }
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
        } else if (event.data.type === 'perfect-freehand-generate-ai') {
            const iframes = document.querySelectorAll('iframe');
            for (const iframe of Array.from(iframes)) {
                if (iframe.contentWindow === event.source) {
                    const blockElement = this.findBlockElement(iframe);
                    if (blockElement) {
                        this.handleGenerateForAI(event.data.blob, event.data.filename, iframe, blockElement);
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

    private async handleGenerateForAI(blob: Blob, filename: string, iframe: HTMLIFrameElement, blockElement: HTMLElement) {
        try {
            const form = new FormData();
            form.append("assetsDirPath", "/assets/");
            form.append("file[]", new File([blob], filename, { type: "image/png" }));
            
            const uploadRes = await fetch("/api/asset/upload", { method: "POST", body: form });
            const uploadData = await uploadRes.json();
            
            if (!uploadData.data || !uploadData.data.succMap || !uploadData.data.succMap[filename]) {
                throw new Error("Asset upload failed");
            }
            
            const assetPath = uploadData.data.succMap[filename];
            
            const data = await this.loadData("settings.json");
            const agentInboxDocId = data?.agentInboxDocId?.trim();
            
            const blockId = blockElement.getAttribute('data-node-id');
            const insertPayload: any = {
                dataType: "markdown",
                data: `![${filename}](${assetPath})`
            };
            
            let targetDocId = "";

            if (agentInboxDocId) {
                insertPayload.parentID = agentInboxDocId;
                targetDocId = agentInboxDocId;
            } else if (blockId) {
                insertPayload.previousID = blockId;
                
                const blockInfoRes = await fetchPost("/api/block/getBlockInfo", { id: blockId });
                targetDocId = blockInfoRes?.data?.rootID;
            } else {
                throw new Error("Could not determine where to insert block");
            }
            
            const insertRes = await fetchPost("/api/block/insertBlock", insertPayload);
            const newBlockId = insertRes?.data?.[0]?.doOperations?.[0]?.id;
            
            iframe.contentWindow?.postMessage({ type: 'perfect-freehand-generate-ai-success' }, '*');
            
            if (newBlockId && targetDocId) {
                this.showAIHandoffDialog(newBlockId, targetDocId);
            }
            
        } catch (e) {
            console.error('[Perfect Freehand] AI Generate error', e);
            iframe.contentWindow?.postMessage({ 
                type: 'perfect-freehand-generate-ai-error', 
                error: String(e) 
            }, '*');
        }
    }

    private showAIHandoffDialog(blockId: string, docId: string) {
        const dialog = new Dialog({
            title: "AI Agent Handoff",
            content: `
            <div class="b3-dialog__content">
                <p>${this.i18n.imageInsertedSuccess || "Image materialized & referenced! Block ID copied to clipboard for AI Agent."}</p>
                <div style="margin-top: 16px; background: var(--b3-theme-background-light); padding: 12px; border-radius: 6px; user-select: text;">
                    <p style="margin-bottom: 8px;"><strong>Block ID:</strong> <code>${blockId}</code></p>
                    <p style="margin-bottom: 8px;"><strong>Document ID:</strong> <code>${docId}</code></p>
                    <p style="margin-top: 16px; color: var(--b3-theme-on-surface-light);">Example prompt for agent:</p>
                    <code style="display: block; padding: 8px; background: var(--b3-theme-background); margin-top: 4px; word-break: break-all;">
                        Analyze the handwriting in block ${blockId}
                    </code>
                </div>
            </div>
            <div class="b3-dialog__action">
                <button class="b3-button b3-button--cancel" id="aiHandoffClose">Close</button>
                <button class="b3-button b3-button--primary" id="aiHandoffCopy">Copy ID & Close</button>
            </div>`,
            width: "500px",
        });

        const closeBtn = dialog.element.querySelector("#aiHandoffClose");
        const copyBtn = dialog.element.querySelector("#aiHandoffCopy");

        closeBtn?.addEventListener("click", () => dialog.destroy());
        copyBtn?.addEventListener("click", () => {
            navigator.clipboard.writeText(blockId);
            showMessage("Copied block ID: " + blockId);
            dialog.destroy();
        });
    }
}
