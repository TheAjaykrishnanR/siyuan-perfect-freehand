import { getStroke } from "../perfect-freehand/packages/perfect-freehand/src/getStroke";
import "./app.scss";

const average = (a: number, b: number) => (a + b) / 2;

function getSvgPathFromStroke(points: number[][], closed = true) {
    const len = points.length;
    if (len < 4) return "";
    let a = points[0];
    let b = points[1];
    const c = points[2];
    let result = `M${a[0].toFixed(2)},${a[1].toFixed(2)} Q${b[0].toFixed(2)},${b[1].toFixed(2)} ${average(b[0], c[0]).toFixed(2)},${average(b[1], c[1]).toFixed(2)} T`;
    for (let i = 2, max = len - 1; i < max; i++) {
        a = points[i];
        b = points[i + 1];
        result += `${average(a[0], b[0]).toFixed(2)},${average(a[1], b[1]).toFixed(2)} `;
    }
    if (closed) result += "Z";
    return result;
}

interface StrokeOptions {
    size: number;
    thinning: number;
    smoothing: number;
    streamline: number;
    easing: string;
    color: string;
}

interface Stroke {
    points: number[][];
    options?: StrokeOptions;
}

const easings: Record<string, (t: number) => number> = {
    linear: t => t,
    easeInQuad: t => t * t,
    easeOutQuad: t => t * (2 - t),
    easeInOutQuad: t => t < .5 ? 2 * t * t : -1 + (4 - 2 * t) * t
};

const svg = document.getElementById("canvas") as SVGSVGElement;
const colorInput = document.getElementById('color') as HTMLInputElement;

let strokesGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");
strokesGroup.id = "strokes-group";
svg.appendChild(strokesGroup);

const activePath = document.createElementNS("http://www.w3.org/2000/svg", "path");
activePath.id = "active-path";
svg.appendChild(activePath);

const cursorGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");
cursorGroup.id = "pen-cursor";
cursorGroup.style.display = "block";
cursorGroup.style.pointerEvents = "none";
const cursorDot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
cursorDot.setAttribute("r", "3"); cursorDot.setAttribute("fill", "rgba(0,0,0,0.45)");
cursorDot.setAttribute("stroke", "rgba(255,255,255,0.7)"); cursorDot.setAttribute("stroke-width", "1");
cursorGroup.appendChild(cursorDot);
svg.appendChild(cursorGroup);

let strokes: Stroke[] = [];
let history: Stroke[][] = [];
let redoStack: Stroke[][] = [];
let currentStroke: Stroke | null = null;
let isEraserMode = false;
let eraserHistorySnapshot: Stroke[] | null = null;

const penBtn = document.getElementById('pen') as HTMLButtonElement;
const eraserBtn = document.getElementById('eraser') as HTMLButtonElement;

penBtn?.addEventListener('click', () => {
    isEraserMode = false;
    penBtn.classList.add('active');
    eraserBtn.classList.remove('active');
});

eraserBtn?.addEventListener('click', () => {
    isEraserMode = true;
    eraserBtn.classList.add('active');
    penBtn.classList.remove('active');
});

colorInput.addEventListener('input', () => {
});

function getCurrentOptions(): StrokeOptions {
    return {
        size: parseFloat((document.getElementById("size") as HTMLInputElement).value) || 2,
        thinning: parseFloat((document.getElementById("thinning") as HTMLInputElement).value) || 0.5,
        smoothing: parseFloat((document.getElementById("smoothing") as HTMLInputElement).value) || 0,
        streamline: parseFloat((document.getElementById("streamline") as HTMLInputElement).value) || 0.5,
        easing: (document.getElementById("easing") as HTMLSelectElement).value || "linear",
        color: colorInput.value || "#000000"
    };
}

function createPathElement(stroke: Stroke) {
    const opts = stroke.options || { size: 2, thinning: 0.5, smoothing: 0, streamline: 0.5, easing: "linear", color: "#000000" };
    const easingFn = easings[opts.easing] || easings.linear;
    
    const outlinePoints = getStroke(stroke.points, { 
        size: opts.size, 
        thinning: opts.thinning, 
        smoothing: opts.smoothing, 
        streamline: opts.streamline,
        easing: easingFn
    });
    const pathData = getSvgPathFromStroke(outlinePoints);
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", pathData);
    path.setAttribute("fill", opts.color);
    return path;
}

function render() {
    const newStrokesGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");
    newStrokesGroup.id = "strokes-group";
    strokes.forEach(stroke => {
        newStrokesGroup.appendChild(createPathElement(stroke));
    });
    
    strokesGroup.replaceWith(newStrokesGroup);
    strokesGroup = newStrokesGroup;
    
    updateActivePath();
}

function updateActivePath() {
    if (currentStroke) {
        const opts = currentStroke.options || getCurrentOptions();
        const easingFn = easings[opts.easing] || easings.linear;
        const outlinePoints = getStroke(currentStroke.points, { 
            size: opts.size, 
            thinning: opts.thinning, 
            smoothing: opts.smoothing, 
            streamline: opts.streamline,
            easing: easingFn
        });
        const pathData = getSvgPathFromStroke(outlinePoints);
        activePath.setAttribute("d", pathData);
        activePath.setAttribute("fill", opts.color);
        activePath.style.display = 'block';
    } else {
        activePath.setAttribute("d", "");
        activePath.style.display = 'none';
    }
}

function save() {
    window.parent.postMessage({
        type: 'perfect-freehand-save',
        state: JSON.stringify(strokes)
    }, '*');
}

function undo() {
    if (history.length === 0) return;
    redoStack.push([...strokes]);
    strokes = history.pop()!;
    render();
    save();
}

function redo() {
    if (redoStack.length === 0) return;
    history.push([...strokes]);
    strokes = redoStack.pop()!;
    render();
    save();
}

window.addEventListener('message', (event) => {
    const data = event.data;
    if (data.type === 'perfect-freehand-init') {
        if (data.state) {
            try {
                strokes = JSON.parse(data.state);
                render();
            } catch(e) {
                console.error(e);
            }
        }
    }
});

window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        e.stopPropagation();
        
        if (e.shiftKey) {
            redo();
        } else {
            undo();
        }
    }
});

let activePointerId: number | null = null;

svg.addEventListener("pointerdown", (e) => {
    window.focus();

    if (e.buttons !== 1) return;
    if (activePointerId !== null) return;

    e.preventDefault();

    activePointerId = e.pointerId;
    svg.setPointerCapture(e.pointerId);

    const rect = svg.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (isEraserMode) {
        eraserHistorySnapshot = [...strokes];
        eraseAt(x, y);
    } else {
        cursorGroup.style.display = "none";
        currentStroke = { 
            points: [[x, y, e.pressure || 0.5]],
            options: getCurrentOptions()
        };
        redoStack = [];
    }
});

svg.addEventListener("pointermove", (e) => {
    const rect = svg.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    cursorGroup.setAttribute("transform", `translate(${x}, ${y})`);

    if (activePointerId !== e.pointerId) return;

    e.preventDefault();

    if (isEraserMode) {
        eraseAt(x, y);
    } else {
        if (!currentStroke) return;
        currentStroke.points.push([x, y, e.pressure || 0.5]);
        updateActivePath();
    }
});

function eraseAt(x: number, y: number) {
    const eraserRadius = 15;
    const initialCount = strokes.length;
    
    strokes = strokes.filter(stroke => {
        return !stroke.points.some(p => {
            const dx = p[0] - x;
            const dy = p[1] - y;
            return Math.sqrt(dx * dx + dy * dy) < eraserRadius;
        });
    });

    if (strokes.length !== initialCount) {
        render();
        save();
    }
}

const endStroke = (e: PointerEvent) => {
    if (activePointerId !== e.pointerId) return;
    activePointerId = null;
    
    if (isEraserMode) {
        if (eraserHistorySnapshot && JSON.stringify(eraserHistorySnapshot) !== JSON.stringify(strokes)) {
            history.push(eraserHistorySnapshot);
            redoStack = [];
        }
        eraserHistorySnapshot = null;
        return;
    }

    if (!currentStroke) return;
    history.push([...strokes]);
    strokes.push(currentStroke);
    currentStroke = null;
    cursorGroup.style.display = "block";
    render();
    save();
};

svg.addEventListener("pointerup", (e) => {
    e.preventDefault();
    endStroke(e);
});
svg.addEventListener("pointercancel", (e) => {
    e.preventDefault();
    endStroke(e);
});

svg.addEventListener("pointerenter", (e) => {
    cursorGroup.style.display = "block";
    const rect = svg.getBoundingClientRect();
    cursorGroup.setAttribute("transform", `translate(${e.clientX - rect.left}, ${e.clientY - rect.top})`);
});

const drawerToggle = document.getElementById('drawer-toggle');
const drawerClose = document.getElementById('drawer-close');
const drawer = document.getElementById('toolbar-drawer');

drawerToggle?.addEventListener('click', () => {
    drawer?.classList.add('open');
});

drawerClose?.addEventListener('click', () => {
    drawer?.classList.remove('open');
});

const controls = ['size', 'thinning', 'streamline', 'smoothing'];
controls.forEach(id => {
    const rangeEl = document.getElementById(id) as HTMLInputElement;
    const inputEl = document.getElementById(`${id}-val`) as HTMLInputElement;
    if (rangeEl && inputEl) {
        rangeEl.addEventListener('input', () => {
            inputEl.value = rangeEl.value;
        });
        inputEl.addEventListener('input', () => {
            rangeEl.value = inputEl.value;
        });
    }
});

document.getElementById("undo")?.addEventListener("click", undo);
document.getElementById("redo")?.addEventListener("click", redo);
document.getElementById("clear")?.addEventListener("click", () => {
    if (strokes.length === 0) return;
    if (confirm("Are you sure you want to clear the drawing?")) {
        history.push([...strokes]);
        strokes = [];
        redoStack = [];
        render();
        save();
    }
});

window.parent.postMessage({ type: 'perfect-freehand-ready' }, '*');
