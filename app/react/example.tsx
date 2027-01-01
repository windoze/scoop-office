import { useRef, useState } from "react";
import { ScoopOfficeEditor, type OfficeEditorHandle } from "@scoop-office/react";

export function ReportEditor() {
  const editor = useRef<OfficeEditorHandle>(null);
  const [file, setFile] = useState<File>();
  const [reading, setReading] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");

  function downloadPdf() {
    const bytes = editor.current?.export("pdf");
    if (!bytes) return;
    const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type:"application/pdf" }));
    const link = document.createElement("a");
    link.download = "report.pdf";
    link.href = url;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  return <>
    <input type="file" accept=".docx,.xlsx,.pptx" onChange={e => {
      setError("");
      setFile(e.currentTarget.files?.[0]);
    }} />
    <button onClick={() => setReading(!reading)}>{reading ? "编辑" : "只读"}</button>
    <button onClick={downloadPdf}>导出 PDF</button>
    <span>{dirty ? "有未保存的修改" : ""}</span>
    {error && <p role="alert">{error}</p>}
    <ScoopOfficeEditor ref={editor} initialKind="word" document={file} readOnly={reading}
      style={{height:"80vh"}} onChange={state => setDirty(state.unsaved)}
      onError={error => setError(error.message)} />
  </>;
}
