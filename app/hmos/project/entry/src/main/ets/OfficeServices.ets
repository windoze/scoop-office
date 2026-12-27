import bridge from 'libscoop_bridge.so';
import common from '@ohos.app.ability.common';
import { UIContext } from '@ohos.arkui.UIContext';
import { BusinessError } from '@ohos.base';
import window from '@ohos.window';
import print from '@ohos.print';
import { fileIo as fs, fileUri, picker } from '@kit.CoreFileKit';

enum Service {
  Open = 1, Save, Menu, Print, Title, Exit, Present
}

export class OfficeServices {
  private ui: UIContext;
  private context: common.UIAbilityContext;
  private presented: boolean = false;

  constructor(ui: UIContext) {
    this.ui = ui;
    this.context = ui.getHostContext() as common.UIAbilityContext;
  }

  // Dispatch after returning to ArkUI. In particular a synchronously cancelled
  // picker must not re-enter the editor before it records the request ID.
  handle = (kind: number, id: number, data: string | ArrayBuffer): void => {
    setTimeout(() => {
      this.perform(kind, id, data);
    }, 0);
  };

  private async perform(kind: number, id: number, data: string | ArrayBuffer): Promise<void> {
    try {
      switch (kind) {
        case Service.Open:
        case Service.Save: {
          const value = data as string;
          const split = value.indexOf('\n');
          const types = (split < 0 ? value : value.substring(0, split)).split(',');
          const suffixes = types.map((item: string) => '.' + item);
          const dialog = new picker.DocumentViewPicker(this.context);
          let files: string[];
          if (kind === Service.Open) {
            files = await dialog.select({ maxSelectNumber: 1, fileSuffixFilters: ['支持的文件|' + suffixes.join(',')] });
          } else {
            const name = value.substring(split + 1);
            const dot = name.lastIndexOf('.');
            const preferred = dot > 0 ? suffixes.indexOf(name.substring(dot).toLowerCase()) : -1;
            if (preferred > 0) {
              suffixes.unshift(suffixes.splice(preferred, 1)[0]);
            }
            files = await dialog.save({
              newFileNames: [preferred < 0 ? name : name.substring(0, dot)],
              fileSuffixChoices: suffixes
            });
          }
          if (files.length === 0) {
            bridge.reply(id, 0, '');
          } else {
            const path = new fileUri.FileUri(files[0]).path;
            bridge.reply(id, 1, path);
          }
          break;
        }
        case Service.Menu: {
          const result = await this.ui.getPromptAction().showActionMenu({
            title: '打印与导出',
            buttons: [{ text: '打印…', color: '#1B50B9' }, { text: '另存为 PDF…', color: '#1B50B9' }]
          });
          bridge.reply(id, 1, result.index === 0 ? 'print' : 'pdf');
          break;
        }
        case Service.Print: {
          await this.printDocument(data as ArrayBuffer, id);
          bridge.reply(id, 1, '已打开系统打印');
          break;
        }
        case Service.Title: {
          const main = await window.getLastWindow(this.context);
          await main.setWindowTitle(data as string);
          break;
        }
        case Service.Exit:
          await this.context.terminateSelf();
          break;
        case Service.Present: {
          const main = await window.getLastWindow(this.context);
          if (data === 'enter') {
            if (main.getWindowStatus() === window.WindowStatusType.FLOATING) {
              await main.maximize(window.MaximizePresentation.ENTER_IMMERSIVE);
              this.presented = true;
            }
          } else if (this.presented) {
            this.presented = false;
            await main.recover();
          }
          break;
        }
      }
    } catch (failure) {
      const error = failure as BusinessError;
      if (id === 0) {
        console.warn(`Window service ${kind} failed (${error.code})`);
      } else if (kind === Service.Menu && error.code === 100001) {
        bridge.reply(id, 0, '');
      } else {
        const action = kind === Service.Print ? '系统打印' : kind === Service.Menu ? '打印菜单' : '文件选择';
        const code = error.code ? `（${error.code}）` : '';
        bridge.reply(id, -1, `${action}不可用${code}`);
      }
    }
  }

  private async printDocument(pdf: ArrayBuffer, id: number): Promise<void> {
    const path = `${this.context.cacheDir}/Office-${Date.now()}-${id}.pdf`;
    const cleanup = (): void => {
      fs.unlink(path).catch(() => {});
    };
    try {
      const file = await fs.open(path, fs.OpenMode.CREATE | fs.OpenMode.WRITE_ONLY | fs.OpenMode.TRUNC);
      try {
        if (await fs.write(file.fd, pdf) !== pdf.byteLength) {
          throw new Error('Incomplete PDF');
        }
      } finally {
        await fs.close(file);
      }
      const task = await print.print([fileUri.getUriFromPath(path)], this.context);
      task.on('succeed', cleanup);
      task.on('fail', cleanup);
      task.on('cancel', cleanup);
    } catch (error) {
      cleanup();
      throw error as Error;
    }
  }
}
