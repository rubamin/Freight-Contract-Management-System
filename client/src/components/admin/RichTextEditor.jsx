import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Box, Button, Divider, Stack, Tooltip } from "@mui/material";
import {
  FormatBold,
  FormatItalic,
  FormatUnderlined,
  FormatListBulleted,
  FormatListNumbered,
  FormatAlignLeft,
  FormatAlignCenter,
  FormatClear,
  InsertLink,
  Image as ImageIcon,
  FormatColorText,
  Code,
} from "@mui/icons-material";

// Small rich-text editor for email bodies, headers and footers (Admin >
// Email Templates). Built on contentEditable, so no extra package is
// needed. "HTML" switches to the raw HTML for anything the toolbar can't
// do. The parent can call ref.insertText("{{name}}") to drop a
// placeholder where the cursor was.

const TOOLBAR = [
  { cmd: "bold", title: "Bold", icon: <FormatBold fontSize="small" /> },
  { cmd: "italic", title: "Italic", icon: <FormatItalic fontSize="small" /> },
  { cmd: "underline", title: "Underline", icon: <FormatUnderlined fontSize="small" /> },
  { cmd: "insertUnorderedList", title: "Bulleted list", icon: <FormatListBulleted fontSize="small" /> },
  { cmd: "insertOrderedList", title: "Numbered list", icon: <FormatListNumbered fontSize="small" /> },
  { cmd: "justifyLeft", title: "Align left", icon: <FormatAlignLeft fontSize="small" /> },
  { cmd: "justifyCenter", title: "Align centre", icon: <FormatAlignCenter fontSize="small" /> },
  { cmd: "removeFormat", title: "Remove formatting", icon: <FormatClear fontSize="small" /> },
];

const toolButtonSx = { minWidth: 34, px: 0.75, py: 0.5, color: "text.secondary", borderColor: "divider" };

const RichTextEditor = forwardRef(({ value, onChange, minHeight = 220 }, ref) => {
  const editorRef = useRef(null);
  const textareaRef = useRef(null);
  const savedRange = useRef(null);
  const [htmlMode, setHtmlMode] = useState(false);

  // Only push `value` into the editor when it changed from outside (loading
  // a template, "Restore default"), so typing never moves the cursor.
  useEffect(() => {
    const el = editorRef.current;
    if (!htmlMode && el && el.innerHTML !== value) {
      el.innerHTML = value || "";
    }
  }, [value, htmlMode]);

  const emit = useCallback(() => {
    if (editorRef.current) onChange(editorRef.current.innerHTML);
  }, [onChange]);

  const rememberSelection = () => {
    const selection = window.getSelection();
    if (selection && selection.rangeCount > 0 && editorRef.current?.contains(selection.anchorNode)) {
      savedRange.current = selection.getRangeAt(0).cloneRange();
    }
  };

  const restoreSelection = () => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    const selection = window.getSelection();
    if (savedRange.current && selection) {
      selection.removeAllRanges();
      selection.addRange(savedRange.current);
    }
  };

  const run = (cmd, arg = null) => {
    restoreSelection();
    document.execCommand(cmd, false, arg);
    rememberSelection();
    emit();
  };

  const askAndRun = (cmd, question) => {
    rememberSelection();
    const url = window.prompt(question, "https://");
    if (url && url !== "https://") run(cmd, url);
  };

  useImperativeHandle(ref, () => ({
    insertText(text) {
      if (htmlMode) {
        const ta = textareaRef.current;
        if (!ta) return;
        const start = ta.selectionStart ?? ta.value.length;
        const end = ta.selectionEnd ?? start;
        onChange(ta.value.slice(0, start) + text + ta.value.slice(end));
        requestAnimationFrame(() => {
          ta.focus();
          ta.selectionStart = start + text.length;
          ta.selectionEnd = start + text.length;
        });
        return;
      }
      run("insertText", text);
    },
  }));

  const keepFocus = (event) => event.preventDefault();

  return (
    <Box sx={{ border: "1px solid", borderColor: "divider", borderRadius: 1, bgcolor: "background.paper" }}>
      <Stack direction="row" spacing={0.5} useFlexGap sx={{ flexWrap: "wrap", p: 0.75, bgcolor: "grey.50", borderBottom: "1px solid", borderColor: "divider" }}>
        {TOOLBAR.map((tool) => (
          <Tooltip key={tool.cmd} title={tool.title}>
            <span>
              <Button size="small" variant="outlined" sx={toolButtonSx} disabled={htmlMode} onMouseDown={keepFocus} onClick={() => run(tool.cmd)} aria-label={tool.title}>
                {tool.icon}
              </Button>
            </span>
          </Tooltip>
        ))}
        <Tooltip title="Text colour">
          <Button component="label" size="small" variant="outlined" sx={toolButtonSx} disabled={htmlMode} aria-label="Text colour">
            <FormatColorText fontSize="small" />
            <input
              type="color"
              style={{ width: 18, height: 16, padding: 0, border: 0, marginLeft: 4, background: "none" }}
              disabled={htmlMode}
              onMouseDown={rememberSelection}
              onChange={(e) => run("foreColor", e.target.value)}
            />
          </Button>
        </Tooltip>
        <Tooltip title="Link">
          <span>
            <Button size="small" variant="outlined" sx={toolButtonSx} disabled={htmlMode} onMouseDown={keepFocus} onClick={() => askAndRun("createLink", "Link address (https://...)")} aria-label="Link">
              <InsertLink fontSize="small" />
            </Button>
          </span>
        </Tooltip>
        <Tooltip title="Image (must be reachable from the internet)">
          <span>
            <Button size="small" variant="outlined" sx={toolButtonSx} disabled={htmlMode} onMouseDown={keepFocus} onClick={() => askAndRun("insertImage", "Image address (https://...). The image must be reachable from the internet.")} aria-label="Image">
              <ImageIcon fontSize="small" />
            </Button>
          </span>
        </Tooltip>
        <Divider flexItem orientation="vertical" sx={{ mx: 0.5 }} />
        <Box sx={{ flexGrow: 1 }} />
        <Button size="small" variant={htmlMode ? "contained" : "outlined"} startIcon={<Code fontSize="small" />} onClick={() => setHtmlMode((mode) => !mode)} sx={{ textTransform: "none" }}>
          {htmlMode ? "Back to editor" : "HTML"}
        </Button>
      </Stack>

      {htmlMode ? (
        <Box
          component="textarea"
          ref={textareaRef}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          sx={{ display: "block", width: "100%", minHeight, border: 0, outline: "none", p: 1.5, fontFamily: "Consolas, monospace", fontSize: 13, resize: "vertical", boxSizing: "border-box" }}
        />
      ) : (
        <Box
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          onInput={emit}
          // Paste as plain text: copied text otherwise brings its own font and size.
          onPaste={(e) => {
            const text = e.clipboardData?.getData("text/plain");
            if (text === undefined) return;
            e.preventDefault();
            document.execCommand("insertText", false, text);
            rememberSelection();
            emit();
          }}
          onBlur={() => {
            rememberSelection();
            emit();
          }}
          onKeyUp={rememberSelection}
          onMouseUp={rememberSelection}
          sx={{ minHeight, maxHeight: 520, overflowY: "auto", p: 1.5, outline: "none", fontSize: 14, lineHeight: 1.6, "& p": { m: "0 0 10px" }, "& table": { maxWidth: "100%" } }}
        />
      )}
    </Box>
  );
});

RichTextEditor.displayName = "RichTextEditor";

export default RichTextEditor;
