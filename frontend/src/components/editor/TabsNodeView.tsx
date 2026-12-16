import {
  NodeViewWrapper,
  NodeViewContent,
  type NodeViewProps,
} from "@tiptap/react";
import { Box, Tabs, Tab, IconButton } from "@mui/material";
import { Plus, Trash2, Square, Link2 } from "lucide-react";
import React from "react";
import { useIsEditable } from "../../hooks/useIsEditable";

export const TabsNodeView = (props: NodeViewProps) => {
  const { node, updateAttributes, getPos, editor } = props;
  const [selected, setActiveTab] = React.useState(0);
  const activeTab = Math.max(0, Math.min(selected, node.childCount - 1));
  const [copied, setCopied] = React.useState("");
  const container = React.useRef<HTMLDivElement>(null);
  // A nested target must also open each of its outer panels.
  const currentNode = React.useRef(node);
  React.useLayoutEffect(() => {
    currentNode.current = node;
  }, [node]);
  React.useEffect(() => {
    const reveal = () => {
      const node = currentNode.current;
      const target = new URLSearchParams(window.location.hash.slice(1)).get(
        "tab",
      );
      if (!target) return;
      for (let i = 0; i < node.childCount; i++) {
        const panel = node.child(i);
        const exact = panel.attrs.tabId === target;
        let nested = false;
        panel.descendants((n: typeof panel) => {
          if (n.type.name === "tabItem" && n.attrs.tabId === target)
            nested = true;
        });
        if (exact || nested) {
          setActiveTab(i);
          if (exact)
            requestAnimationFrame(() =>
              container.current?.scrollIntoView?.({ block: "nearest" }),
            );
          return;
        }
      }
    };
    reveal();
    window.addEventListener("hashchange", reveal);
    return () => window.removeEventListener("hashchange", reveal);
  }, [node.type, node.childCount]);

  const handleTabChange = (_event: React.SyntheticEvent, newValue: number) => {
    setActiveTab(newValue);
    setCopied("");
  };

  const addTab = () => {
    if (typeof getPos === "function") {
      const start = getPos();
      if (start == null) return;
      const pos = start + node.nodeSize - 1; // position at end of TabsContainer
      editor
        .chain()
        .focus()
        .insertContentAt(pos, {
          type: "tabItem",
          attrs: {
            label: `Tab ${node.childCount + 1}`,
            tabId: Math.random().toString(36).substr(2, 9),
          },
          content: [{ type: "paragraph" }],
        })
        .run();
    }
  };

  const removeTab = (index: number) => {
    if (node.childCount <= 1) return;

    const start = getPos();
    if (start == null) return;
    let childPos = start + 1;
    for (let i = 0; i < index; i++) {
      childPos += node.child(i).nodeSize;
    }
    const childNode = node.child(index);

    editor
      .chain()
      .deleteRange({ from: childPos, to: childPos + childNode.nodeSize })
      .run();

    if (activeTab === index) {
      setActiveTab(Math.max(0, index - 1));
    } else if (activeTab > index) {
      setActiveTab(activeTab - 1);
    }
  };

  const updateTabLabel = (index: number, newLabel: string) => {
    const start = getPos();
    if (start == null) return;
    let childPos = start + 1;
    for (let i = 0; i < index; i++) {
      childPos += node.child(i).nodeSize;
    }
    editor.view.dispatch(
      editor.view.state.tr.setNodeMarkup(childPos, undefined, {
        ...node.child(index).attrs,
        label: newLabel,
      }),
    );
  };

  const isEditable = useIsEditable(editor);

  // Normalize: ensure every tabItem has a unique tabId
  React.useEffect(() => {
    if (!isEditable) return;
    let needsUpdate = false;
    const tr = editor.state.tr;
    let childPos = (getPos() ?? -1) + 1;

    if (childPos > 0) {
      node.forEach((child) => {
        if (!child.attrs.tabId) {
          needsUpdate = true;
          tr.setNodeMarkup(childPos, undefined, {
            ...child.attrs,
            tabId: Math.random().toString(36).substr(2, 9),
          });
        }
        childPos += child.nodeSize;
      });

      if (needsUpdate) {
        tr.setMeta("addToHistory", false);
        // Avoid triggering immediate autosave spam for normalization
        tr.setMeta("isNormalization", true);
        editor.view.dispatch(tr);
      }
    }
  }, [node, getPos, editor, isEditable]);

  const domId = "tabs-" + React.useId().replace(/[^a-zA-Z0-9_-]/g, "");
  // Get the active tab's ID for CSS targeting
  const activeTabNode =
    node.childCount > activeTab ? node.child(activeTab) : null;
  const activeTabId = activeTabNode?.attrs?.tabId;

  const showBorder = node.attrs.showBorder || false;
  const displayBorder = isEditable || showBorder;

  const toggleBorder = () => {
    updateAttributes({ showBorder: !showBorder });
  };

  // Convert node.content (Fragment) to an array for map
  const tabsArray: (typeof node)[] = [];
  node.content.forEach((child) => {
    tabsArray.push(child);
  });

  return (
    <NodeViewWrapper className="tabs-macro-wrapper">
      <Box
        sx={{
          border: displayBorder
            ? "var(--border-width) var(--border-style) var(--border-color)"
            : "none",
          borderRadius: "var(--border-radius-card)",
          overflow: "hidden",
          my: 2,
        }}
      >
        <Box
          ref={container}
          sx={{
            borderBottom: displayBorder
              ? "var(--border-width) var(--border-style) var(--border-color)"
              : "none",
            bgcolor: "var(--panel-color)",
            color: "var(--text-primary)",
            display: "flex",
            alignItems: "center",
          }}
        >
          <Tabs
            aria-label="Page tabs"
            value={activeTab}
            onChange={handleTabChange}
            variant="scrollable"
            scrollButtons="auto"
          >
            {tabsArray.map((child, index) => (
              <Tab
                key={child.attrs.tabId || index}
                aria-label={child.attrs.label}
                value={index}
                component="div"
                label={
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <input
                      value={child.attrs.label}
                      onChange={(e) => updateTabLabel(index, e.target.value)}
                      style={{
                        background: "transparent",
                        border: "none",
                        color: "inherit",
                        fontFamily: "inherit",
                        fontSize: "inherit",
                        fontWeight: "inherit",
                        width:
                          Math.max(30, child.attrs.label.length * 8) + "px",
                        outline: "none",
                        pointerEvents: isEditable ? "auto" : "none",
                      }}
                      readOnly={!isEditable}
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveTab(index);
                      }}
                    />
                    {isEditable && node.childCount > 1 && (
                      <Trash2
                        size={14}
                        style={{ cursor: "pointer", opacity: 0.5 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          removeTab(index);
                        }}
                      />
                    )}
                  </Box>
                }
              />
            ))}
          </Tabs>
          {isEditable && (
            <>
              <IconButton
                size="small"
                onClick={addTab}
                sx={{ ml: 1 }}
                title="Add Tab"
              >
                <Plus size={18} />
              </IconButton>
              <IconButton
                size="small"
                onClick={toggleBorder}
                title={
                  showBorder
                    ? "Hide Border in Read Mode"
                    : "Show Border in Read Mode"
                }
                color={showBorder ? "primary" : "default"}
              >
                <Square size={18} />
              </IconButton>
            </>
          )}
          <Box sx={{ flexGrow: 1 }} />
          {activeTabId && (
            <IconButton
              size="small"
              title="Copy link to tab"
              aria-label="Copy link to tab"
              sx={{ color: "var(--text-primary)" }}
              onClick={async () => {
                const url = new URL(
                  window.location.pathname,
                  window.location.origin,
                );
                url.hash = new URLSearchParams({ tab: activeTabId }).toString();
                try {
                  await navigator.clipboard.writeText(url.href);
                  setCopied("Copied");
                } catch {
                  setCopied("Clipboard unavailable");
                }
              }}
            >
              <Link2 size={16} />
            </IconButton>
          )}
          {copied && <small role="status">{copied}</small>}
          {isEditable && (
            <IconButton
              size="small"
              onClick={() => props.deleteNode()}
              sx={{ mr: 1 }}
              color="error"
              title="Delete entire macro"
            >
              <Trash2 size={16} />
            </IconButton>
          )}
        </Box>

        <Box sx={{ p: displayBorder ? 2 : 0, py: 2 }}>
          {/* We use robust CSS attribute selectors to show only the active tab item */}
          <div
            id={domId}
            className="tabs-content-container"
            style={{ position: "relative" }}
          >
            <style>{`
              #${domId} [data-type="tab-item"]:not(#${domId} .tabs-content-container [data-type="tab-item"]):not(:nth-child(${activeTab + 1})) {
                display: none !important;
              }
            `}</style>
            <NodeViewContent />
          </div>
        </Box>
      </Box>
    </NodeViewWrapper>
  );
};
