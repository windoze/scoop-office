import type { CSSProperties, ForwardRefExoticComponent, RefAttributes } from "react";

export type DocumentKind = "word" | "sheet" | "slides";
export type Workspace = DocumentKind | "home";
export type DocumentData = Blob | ArrayBuffer | Uint8Array;
export type OfficeDocument = File | { name: string; data: DocumentData };
export type OfficeState = Readonly<{
  kind: Workspace;
  id: number;
  name: string;
  revision: number;
  dirty: boolean;
  unsaved: boolean;
  busy: boolean;
  readOnly: boolean;
  prompt: string;
  information: boolean;
}>;

export interface OfficeEditorHandle {
  readonly state: OfficeState;
  readonly renderer: string;
  readonly done: Promise<number>;
  open(file: File): Promise<OfficeState>;
  open(name: string, data: DocumentData): Promise<OfficeState>;
  newDocument(kind: DocumentKind): OfficeState;
  switchTo(kind: Workspace): OfficeState;
  setReadOnly(value: boolean): OfficeState;
  confirm(discard: boolean): OfficeState;
  export(format?: string): Uint8Array;
  save(): OfficeState;
  print(): OfficeState;
  onChange(handler: (state: OfficeState) => void): () => void;
  destroy(): Promise<number>;
}

type MaybePromise<T> = T | Promise<T>;
export interface ScoopOfficeEditorProps {
  src?: string | URL;
  renderer?: "auto" | "raster" | "webgl2" | "webgpu";
  initialKind?: Workspace;
  document?: OfficeDocument | null;
  readOnly?: boolean;
  label?: string;
  className?: string;
  style?: CSSProperties;
  onReady?: (editor: OfficeEditorHandle) => void;
  onChange?: (state: OfficeState) => void;
  onTitle?: (title: string) => void;
  onClose?: () => void;
  onError?: (error: Error) => void;
  onSave?: (name: string, bytes: Uint8Array) => MaybePromise<boolean | void>;
  onPrint?: (pdf: Uint8Array) => MaybePromise<void>;
  pick?: (suggestedName: string, accept: string) => MaybePromise<File | string | null>;
}

export declare const ScoopOfficeEditor: ForwardRefExoticComponent<
  ScoopOfficeEditorProps & RefAttributes<OfficeEditorHandle>
>;
