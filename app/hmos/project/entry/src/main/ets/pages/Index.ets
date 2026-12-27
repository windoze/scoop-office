import bridge from 'libscoop_bridge.so';
import { KeyCode } from '@ohos.multimodalInput.keyCode';
import { OfficeServices } from '../OfficeServices';
import { HostWindow } from '../HostWindow';

@Entry
@Component
struct Index {
  @StorageProp('scoopConfigurationRevision') @Watch('configurationChanged') revision: number = 0;
  private host?: HostWindow;

  aboutToAppear(): void {
    this.host = new HostWindow(this.getUIContext());
    this.host.observe();
  }

  aboutToDisappear(): void {
    this.host?.dispose();
    this.host = undefined;
    bridge.unbind();
  }

  configurationChanged(): void {
    this.host?.publish();
  }

  onBackPress(): boolean {
    return this.host?.back() ?? false;
  }

  handleKey(event: KeyEvent): void {
    if (event.keyCode === KeyCode.KEYCODE_BACK) { return; }
    const flags = (event.getModifierKeyState?.(['Ctrl']) ? 1 : 0) |
      (event.getModifierKeyState?.(['Shift']) ? 2 : 0) |
      (event.getModifierKeyState?.(['Alt']) ? 4 : 0) | (event.metaKey ? 16 : 0) |
      (event.isCapsLockOn ? 32 : 0) | (event.isNumLockOn ? 64 : 0) |
      (event.isScrollLockOn ? 128 : 0);
    let scalar = event.unicode ?? 0;
    if ((flags & 1) !== 0 && (flags & 4) === 0) {
      // Ctrl chords often arrive with a control code instead of a printable
      // scalar. The native key mapping needs the logical character as well.
      if (event.keyCode >= KeyCode.KEYCODE_A && event.keyCode <= KeyCode.KEYCODE_Z) {
        scalar = 97 + event.keyCode - KeyCode.KEYCODE_A;
      } else if (event.keyCode >= KeyCode.KEYCODE_0 && event.keyCode <= KeyCode.KEYCODE_9) {
        scalar = 48 + event.keyCode - KeyCode.KEYCODE_0;
      }
    }
    // Some desktop keyboards omit unicode for unshifted number keys. Only
    // translate keys delivered by onKeyEvent after the IME had first refusal.
    if (scalar === 0 && (flags & 23) === 0 &&
        event.keyCode >= KeyCode.KEYCODE_0 && event.keyCode <= KeyCode.KEYCODE_9) {
      scalar = 48 + event.keyCode - KeyCode.KEYCODE_0;
    }
    bridge.key(event.keyCode, event.type === KeyType.Down, scalar, flags);
    event.stopPropagation();
  }

  build() {
    Column() {
      XComponent({ id: 'scoop-view', type: XComponentType.SURFACE, libraryname: 'scoop_bridge' })
        .id('scoop-surface').width('100%').height('100%')
        .focusable(true).focusOnTouch(true).defaultFocus(true)
        .onKeyPreIme((event: KeyEvent): boolean => {
          if (!event.getModifierKeyState?.(['Ctrl']) || event.getModifierKeyState?.(['Alt'])) {
            return false;
          }
          if ((event.keyCode >= KeyCode.KEYCODE_A && event.keyCode <= KeyCode.KEYCODE_Z) ||
              (event.keyCode >= KeyCode.KEYCODE_0 && event.keyCode <= KeyCode.KEYCODE_9)) {
            this.handleKey(event);
            return true;
          }
          return false;
        })
        .onLoad(() => {
          this.host?.publish();
          const services = new OfficeServices(this.getUIContext());
          bridge.connect(this.getUIContext(), services.handle);
          this.getUIContext().getFocusController().requestFocus('scoop-surface');
        })
        .onMouse((event: MouseEvent) => {
          if (event.button !== MouseButton.Back && event.button !== MouseButton.Forward) {
            bridge.mouse(event.action, event.button, event.x, event.y, 0, 0);
          }
        })
        .onAxisEvent((event: AxisEvent) => {
          const dx = event.getHorizontalAxisValue();
          const dy = event.getVerticalAxisValue();
          if (dx !== 0 || dy !== 0) {
            bridge.mouse(6, MouseButton.None, event.x, event.y, -dx, -dy);
          }
        })
        .onAreaChange((_, area) => { this.host?.layout(area); })
        .onDestroy(() => { bridge.unbind(); })
    }.width('100%').height('100%')
      .onKeyEvent((event: KeyEvent) => { this.handleKey(event); })
  }
}
