import React, { useState, useRef } from 'react';
import type { ChangeEvent } from 'react';
import Draggable from 'react-draggable';
import type { DraggableEvent, DraggableData } from 'react-draggable';
import DOMPurify from 'dompurify';

export interface ElementNode {
  id: string;
  tag: string;
  attributes: { [key: string]: string };
  style: React.CSSProperties;
  children: (ElementNode | string)[];
}
const sanitizeHtml = (html: string): string => {
  if (typeof window === 'undefined') {
    return html;
  }
  return DOMPurify.sanitize(html);
};


const parseStyle = (styleString: string | null): React.CSSProperties => {
  if (!styleString) return {};
  const style: React.CSSProperties = {};
  styleString.split(';').forEach((declaration) => {
    const [property, value] = declaration.split(':');
    if (property && value) {
      const camelCaseProp = property
        .trim()
        .replace(/-(\w)/g, (_, c) => c.toUpperCase());
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (style as any)[camelCaseProp] = value.trim();
    }
  });
  return style;
};


const domNodeToElementNode = (node: Node): ElementNode | string => {

  if (node.nodeType === 3 && node.textContent) {
    return node.textContent;
  }

  // Element Node
  if (node.nodeType === 1) {
    const el = node as Element;
    const attributes: { [key: string]: string } = {};

    Array.from(el.attributes).forEach((attr) => {
      if (attr.name !== 'style') {
        attributes[attr.name] = attr.value;
      }
    });

    // Ensure elements are absolutely positioned for dragging
    const style = parseStyle(el.getAttribute('style'));
    style.position = 'absolute'; // Always force absolute positioning
    
    // Convert any relative units to pixels for consistent positioning
    if (style.top && typeof style.top === 'string') {
      if (!style.top.includes('px')) {
        style.top = '0px';
      }
    } else {
      style.top = '0px';
    }
    
    if (style.left && typeof style.left === 'string') {
      if (!style.left.includes('px')) {
        style.left = '0px';
      }
    } else {
      style.left = '0px';
    }

    const tag = el.tagName.toLowerCase();
    // Void elements should not have children
    const isVoidElement = ['img', 'br', 'hr', 'input', 'meta', 'link'].includes(tag);
    
    return {
      id: crypto.randomUUID(),
      tag,
      attributes,
      style,
      children: isVoidElement ? [] : Array.from(el.childNodes).map(domNodeToElementNode),
    };
  }

  return ''; // Fallback for comments, etc.
};

/**
 * Parses a full HTML string into an array of ElementNode objects.
 */
// --- FIX: Removed 'export' to fix Fast Refresh error ---
const htmlToNodes = (html: string): ElementNode[] => {
  if (typeof window === 'undefined') return [];
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  // Add default positioning if not present
  let offsetY = 0;
  return Array.from(doc.body.childNodes)
    .map(domNodeToElementNode)
    .filter((n): n is ElementNode => typeof n === 'object')
    .map(node => {
      if (!node.style.top || !node.style.left) {
        node.style.top = `${offsetY}px`;
        node.style.left = '0px';
        offsetY += 50; // Stagger elements vertically
      }
      return node;
    });
};

/**
 * Serializes a CSSProperties object back into an inline style string.
 */
const serializeStyle = (style: React.CSSProperties): string => {
  return Object.entries(style)
    .map(([key, value]) => {
      const kebabKey = key.replace(/([A-Z])/g, '-$1').toLowerCase();
      return `${kebabKey}: ${value}`;
    })
    .join('; ');
};

/**
 * Recursively converts an ElementNode back into an HTML string.
 */
const nodeToHtmlString = (node: ElementNode | string): string => {
  if (typeof node === 'string') {
    return node;
  }

  const { tag, attributes, style, children } = node;
  const attrs = Object.entries(attributes)
    .map(([key, value]) => `${key}="${value}"`)
    .join(' ');
  const styleString = serializeStyle(style);
  const childrenHtml = children.map(nodeToHtmlString).join('');

  return `<${tag} ${attrs} style="${styleString}">${childrenHtml}</${tag}>`;
};

/**
 * Converts an array of ElementNodes into a single HTML string.
 */
// --- FIX: Removed 'export' to fix Fast Refresh error ---
const nodesToHtml = (nodes: ElementNode[]): string => {
  return nodes.map(nodeToHtmlString).join('\n');
};

/**
 * Generates the final, exportable HTML file content.
 */
const getExportableHtml = (nodes: ElementNode[]): string => {
  const posterContent = nodesToHtml(nodes);

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="generator" content="Gemini AI Editable Poster">
  <title>Edited Poster</title>
  <style>
    body { margin: 0; }
    #poster-wrapper {
      width: 720px;
      height: 720px;
      position: relative;
      overflow: hidden;
      /* This mimics the stage environment */
    }
  </style>
</head>
<body>
  <div id="poster-wrapper">
    ${posterContent}
  </div>
</body>
</html>`;
};

// ============================================================================
// 3. RECURSIVE STATE UPDATER UTILITIES
// ============================================================================

/**
 * Recursively finds and updates a node in the tree.
 */
const updateNode = (
  nodes: (ElementNode | string)[],
  id: string,
  updater: (node: ElementNode) => ElementNode
): (ElementNode | string)[] => {
  return nodes.map((node) => {
    if (typeof node === 'string') return node;
    if (node.id === id) {
      return updater(node);
    }
    return {
      ...node,
      children: updateNode(node.children, id, updater),
    };
  });
};

/**
 * Recursively finds and deletes a node from the tree.
 */
const deleteNode = (
  nodes: (ElementNode | string)[],
  id: string
): (ElementNode | string)[] => {
  return nodes
    .filter((node) => {
      if (typeof node === 'string') return true;
      return node.id !== id;
    })
    .map((node) => {
      if (typeof node === 'string') return node;
      return { ...node, children: deleteNode(node.children, id) };
    });
};

/**
 * Recursively finds a single node by its ID.
 */
const findNode = (
  nodes: (ElementNode | string)[],
  id: string
): ElementNode | null => {
  for (const node of nodes) {
    if (typeof node === 'string') continue;
    if (node.id === id) return node;
    const found = findNode(node.children, id);
    if (found) return found;
  }
  return null;
};

// ============================================================================
// 4. CHILD COMPONENT: EditableElement
// ============================================================================

interface EditableElementProps {
  node: ElementNode;
  selectedElementId: string | null;
  setSelectedElementId: (id: string | null) => void;
  updateElementStyle: (id: string, style: React.CSSProperties) => void;
  updateElementText: (id: string, text: string) => void;
}

const TEXT_ELEMENTS = [
  'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'span', 'strong', 'em',
];

function EditableElement({
  node,
  selectedElementId,
  setSelectedElementId,
  updateElementStyle,
  updateElementText,
}: EditableElementProps) {
  const isSelected = selectedElementId === node.id;
  const isTextElement = TEXT_ELEMENTS.includes(node.tag);
  const [isEditing, setIsEditing] = useState(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const nodeRef = useRef<any>(null);

  const handleDragStop = (_e: DraggableEvent, data: DraggableData) => {
    if (!isEditing) {
      updateElementStyle(node.id, { left: `${data.x}px`, top: `${data.y}px` });
    }
  };

  const position = {
    x: parseFloat(node.style.left as string) || 0,
    y: parseFloat(node.style.top as string) || 0,
  };

  return (
    <Draggable
      bounds="parent" // Restrict to the 720x720 stage
      position={position}
      onStop={handleDragStop}
      onStart={() => setSelectedElementId(node.id)}
      nodeRef={nodeRef}
    >
      {React.createElement(
        node.tag,
        {
          ref: nodeRef,
          ...node.attributes,
          style: {
            ...node.style,
            outline: isSelected ? '2px dashed #007bff' : 'none',
            outlineOffset: '2px',
            cursor: 'move',
          },
          onClick: (e: React.MouseEvent) => {
            e.stopPropagation();
            setSelectedElementId(node.id);
          },
          onDoubleClick: (e: React.MouseEvent) => {
            if (isTextElement) {
              e.stopPropagation();
              e.preventDefault();
              if (nodeRef.current) {
                setIsEditing(true);
                nodeRef.current.focus();
              }
            }
          },
          contentEditable: isTextElement,
          suppressContentEditableWarning: true,
          onInput: isTextElement ? (e: React.FormEvent<HTMLElement>) => {
            updateElementText(node.id, e.currentTarget.innerText);
          } : undefined,
          onBlur: (e: React.FocusEvent<HTMLElement>) => {
            if (isTextElement) {
              setIsEditing(false);
              updateElementText(node.id, e.currentTarget.innerText);
            }
          },
        },
        // Only render children for non-void elements
        ['img', 'br', 'hr', 'input', 'meta', 'link'].includes(node.tag) ? null :
        node.children.map((child, index) => {
          if (typeof child === 'string') {
            return child;
          }
          // Pass props down to nested editable elements
          return (
            <EditableElement
              key={child.id || index}
              node={child}
              selectedElementId={selectedElementId}
              setSelectedElementId={setSelectedElementId}
              updateElementStyle={updateElementStyle}
              updateElementText={updateElementText}
            />
          );
        })
      )}
    </Draggable>
  );
}

// ============================================================================
// 5. CHILD COMPONENT: PropertiesPanel
// ============================================================================

interface PropertiesPanelProps {
  selectedElementId: string | null;
  nodes: ElementNode[];
  updateElementAttribute: (id: string, key: string, value: string) => void;
  updateElementStyle: (id: string, style: React.CSSProperties) => void;
  updateElementText: (id: string, text: string) => void;
}

function PropertiesPanel({
  selectedElementId,
  nodes,
  updateElementAttribute,
  updateElementStyle,
  updateElementText,
}: PropertiesPanelProps) {
  if (!selectedElementId) {
    return (
      <div className="w-64 bg-white border-l p-4">
        <h3 className="font-semibold">Properties</h3>
        <p className="text-sm text-gray-500">Select an element to edit.</p>
      </div>
    );
  }

  const selectedNode = findNode(nodes, selectedElementId);

  if (!selectedNode) return null; // Should not happen

  const isImage = selectedNode.tag === 'img';
  const isText = TEXT_ELEMENTS.includes(selectedNode.tag);

  const handleAttrChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    updateElementAttribute(selectedElementId, e.target.name, e.target.value);
  };

  const handleStyleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    updateElementStyle(selectedElementId, { [e.target.name]: e.target.value });
  };

  const handleColorChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const color = e.target.value.length === 4 ? 
      e.target.value.replace(/^#(.)(.)(.)$/, '#$1$1$2$2$3$3') : 
      e.target.value;
    updateElementStyle(selectedElementId, { color });
  };

  return (
    <div className="w-64 bg-white border-l p-4 space-y-4 overflow-y-auto">
      <h3 className="font-semibold">Edit: &lt;{selectedNode.tag}&gt;</h3>

      {isImage && (
        <div className="space-y-2">
          <label>Image Source (URL)</label>
          <input
            type="url"
            name="src"
            value={selectedNode.attributes.src || ''}
            onChange={handleAttrChange}
          />
          <label>Alt Text</label>
          <input
            type="text"
            name="alt"
            value={selectedNode.attributes.alt || ''}
            onChange={handleAttrChange}
          />
          <label>Width</label>
          <input
            type="text"
            name="width"
            value={selectedNode.attributes.width || ''}
            onChange={handleAttrChange}
          />
          <label>Height</label>
          <input
            type="text"
            name="height"
            value={selectedNode.attributes.height || ''}
            onChange={handleAttrChange}
          />
        </div>
      )}

      {isText && (
        <div className="space-y-2">
          <label>Text Content</label>
          <textarea
            rows={3}
            className="w-full border border-gray-300 rounded-md px-2 py-1 text-sm"
            value={selectedNode.children[0] as string || ''}
            onChange={(e) => updateElementText(selectedElementId, e.target.value)}
          />
          <label>Font Size (e.g., 16px)</label>
          <input
            type="text"
            name="fontSize"
            value={selectedNode.style.fontSize || ''}
            onChange={handleStyleChange}
          />
          <label>Color</label>
          <input
            type="color"
            name="color"
            value={(selectedNode.style.color as string) || '#000000'}
            onChange={handleColorChange}
            className="w-full h-10"
          />
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 6. MAIN APP COMPONENT (formerly page.tsx)
// ============================================================================

export default function App() {
  // --- STATE ---
  const [nodes, setNodes] = useState<ElementNode[]>([]);
  const [selectedElementId, setSelectedElementId] = useState<string | null>(
    null
  );

  // --- REFS ---
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pasteAreaRef = useRef<HTMLTextAreaElement>(null);

  // --- STATE MODIFIERS ---
  const loadHtml = (html: string) => {
    try {
      if (!html.trim()) {
        console.error('Empty HTML provided');
        return;
      }
      const sanitized = sanitizeHtml(html);
      const parsedNodes = htmlToNodes(sanitized);
      if (parsedNodes.length === 0) {
        console.error('No valid nodes found in HTML');
        return;
      }
      setNodes(parsedNodes);
      setSelectedElementId(null);
    } catch (error) {
      console.error('Error loading HTML:', error);
    }
  };

  const addElement = (element: Omit<ElementNode, 'id'>) => {
    const newElement: ElementNode = {
      ...element,
      id: crypto.randomUUID(),
    };
    setNodes((prev) => [...prev, newElement]);
  };

  const deleteElement = (id: string) => {
    setNodes((prev) => deleteNode(prev, id) as ElementNode[]);
    setSelectedElementId(null);
  };

  const updateElementStyle = (id: string, style: React.CSSProperties) => {
    setNodes((prev) =>
      updateNode(prev, id, (node) => ({
        ...node,
        style: { ...node.style, ...style },
      })) as ElementNode[]
    );
  };

  const updateElementAttribute = (id: string, key: string, value: string) => {
    setNodes((prev) =>
      updateNode(prev, id, (node) => ({
        ...node,
        attributes: { ...node.attributes, [key]: value },
      })) as ElementNode[]
    );
  };

  const updateElementText = (id: string, text: string) => {
    setNodes((prev) =>
      updateNode(prev, id, (node) => ({
        ...node,
        // Replaces first child (assuming it's the text)
        children: [text, ...node.children.slice(1).filter(n => typeof n !== 'string')],
      })) as ElementNode[]
    );
  };

  // --- TOOLBAR EVENT HANDLERS ---
  const handleFileImport = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (evt) => {
      const html = evt.target?.result as string;
      loadHtml(html);
    };
    reader.readAsText(file);
    e.target.value = ''; // Reset input
  };

  const handlePasteImport = () => {
    const html = pasteAreaRef.current?.value;
    if (!html?.trim()) {
      alert('Please paste some HTML content first');
      return;
    }
    
    if (html && pasteAreaRef.current) {
      try {
        // Validate if it's valid HTML by attempting to parse it
        const parser = new DOMParser();
        const doc = parser.parseFromString(html, 'text/html');
        if (doc.body.children.length === 0) {
          alert('No valid HTML elements found in the pasted content');
          return;
        }
        
        loadHtml(html);
        pasteAreaRef.current.value = '';
      } catch (error) {
        alert('Error parsing HTML. Please check your input.');
        console.error('Parse error:', error);
      }
    }
  };

  const handleExport = () => {
    const html = getExportableHtml(nodes);
    const blob = new Blob([html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'poster.html';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const addText = () => {
    const newElement: ElementNode = {
      id: crypto.randomUUID(),
      tag: 'p',
      attributes: {},
      style: {
        position: 'absolute',
        top: '50px',
        left: '50px',
        fontSize: '16px',
        color: '#555555',
        margin: '0',
        padding: '0',
        cursor: 'move',
      },
      children: ['New Text Block'],
    };
    setNodes(prev => [...prev, newElement]);
  };

  const addImage = () => {
    addElement({
      tag: 'img',
      attributes: {
        src: 'https://via.placeholder.com/150',
        alt: 'Placeholder Image',
        width: '150',
        height: '150',
      },
      style: {
        position: 'absolute',
        top: '100px',
        left: '100px',
      },
      children: [], // Empty array for void elements
    });
  };

  // --- RENDER ---
  return (
    <main className="flex flex-col h-screen w-screen bg-gray-100">
      {/* 1. Toolbar */}
      <div className="w-full bg-white border-b border-gray-200 p-2 flex items-center gap-2 flex-wrap">
        <input
          type="file"
          ref={fileInputRef}
          onChange={handleFileImport}
          className="hidden"
          accept=".html"
        />
        <button onClick={() => fileInputRef.current?.click()} className="btn">
          Import .html
        </button>
        <textarea
          ref={pasteAreaRef}
          placeholder="Or paste HTML here"
          className="text-xs p-1 border rounded w-64"
          rows={2}
        />
        <button onClick={handlePasteImport} className="btn">
          Load Paste
        </button>
        <div className="ml-auto flex gap-2">
          <button onClick={addText} className="btn">
            Add Text
          </button>
          <button onClick={addImage} className="btn">
            Add Image
          </button>
          <button
            onClick={() =>
              selectedElementId && deleteElement(selectedElementId)
            }
            disabled={!selectedElementId}
            className="btn-danger"
          >
            Delete
          </button>
          <button onClick={handleExport} className="btn-primary">
            Export HTML
          </button>
        </div>
      </div>

      {/* 2. Main Content Area */}
      <div className="flex flex-1 overflow-hidden">
        {/* 2.1 Stage */}
        <div
          id="stage-wrapper"
          className="flex-1 flex items-center justify-center p-8 overflow-auto"
          onClick={() => setSelectedElementId(null)} // Deselect on background click
        >
          <div
            id="stage"
            className="w-[720px] h-[720px] bg-white shadow-lg relative overflow-hidden shrink-0"
            style={{ position: 'relative' }}
            onClick={(e) => e.stopPropagation()} // Prevent deselection when clicking stage
          >
            {nodes.map((node) => (
              <EditableElement
                key={node.id}
                node={node}
                selectedElementId={selectedElementId}
                setSelectedElementId={setSelectedElementId}
                updateElementStyle={updateElementStyle}
                updateElementText={updateElementText}
              />
            ))}
          </div>
        </div>

        {/* 2.2 Properties Panel */}
        <PropertiesPanel
          selectedElementId={selectedElementId}
          nodes={nodes}
          updateElementAttribute={updateElementAttribute}
          updateElementStyle={updateElementStyle}
          updateElementText={updateElementText}
        />
      </div>
    </main>
  );
}