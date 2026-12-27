export interface ViewState {
  scale: number;
  textScale: number;
  x: number;
  y: number;
  top: number;
  left: number;
  bottom: number;
  right: number;
  titleButtonInset: number;
  width: number;
  height: number;
  focused: boolean;
  dark: boolean;
  reduced: boolean;
  rtl: boolean;
  language: string;
}
export const connect: (context: Object,
  service: (kind: number, id: number, payload: string | ArrayBuffer) => void) => void;
export const reply: (id: number, status: number, result: string) => void;
export const update: (state: ViewState) => void;
export const activity: (foreground: boolean) => void;
export const unbind: () => void;
export const close: () => void;
export const key: (code: number, pressed: boolean, unicode: number, flags: number) => void;
export const keyboard: (state: number, x: number, y: number, width: number, height: number) => void;
export const keyboardVisible: () => boolean;
export const mouse: (action: number, button: number, x: number, y: number, dx: number, dy: number) => void;
