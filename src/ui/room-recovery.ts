import { appChannel } from '../core/channel.ts';
import { backUpOwner, recoverOwner } from '../net/room.ts';
import { newRecoveryCode, parseRecoveryCode } from '../net/room-recovery.ts';
import { copyText, downloadText } from './clipboard.ts';
import { cycleDialogTab } from './dialog-keys.ts';

/** 与邀请链接隔开。恢复码不写进页面地址、HTML 属性、自动存档或普通进度。 */
export function openOwnerRecovery(code: string | undefined, done: (message?: string) => void) {
  const exporting = code !== undefined;
  const channel = appChannel() === 'beta' ? '测试服' : '正式服';
  const mask = document.createElement('div');
  mask.className = 'modal-mask owner-recovery';
  mask.innerHTML = `<section class="modal modal-narrow" role="dialog" aria-modal="true" aria-labelledby="recovery-name">
    <div class="modal-head">
      <h2 id="recovery-name">${exporting ? '备份房主恢复码' : '找回房主权限'}</h2>
      <p data-room-name></p>
    </div>
    <div class="modal-body">
      <div class="recovery-guide">${exporting
        ? '持码人可以接管这局并解散房间。请单独保存，不要发给其他玩家。'
        : '确认后，房主席位转到此浏览器，原凭证和本次恢复码失效。归档房仍保留原期限，恢复原房后才重新计时。'}</div>
      <div data-secret ${exporting ? 'hidden' : ''}>
        <label class="field-label" for="owner-proof">房主恢复码</label>
        <div class="recovery-row">
          <input class="text-input" id="owner-proof" type="password" autocomplete="off" spellcheck="false"
            maxlength="128" placeholder="粘贴私密恢复码" ${exporting ? 'readonly' : ''}/>
          <button type="button" class="btn btn-sm" data-owner="show">显示</button>
        </div>
        <div class="recovery-row">
          ${exporting
            ? '<button type="button" class="btn" data-owner="copy">复制恢复码</button><button type="button" class="btn btn-primary" data-owner="save">下载文件</button>'
            : '<button type="button" class="btn" data-owner="load">从文件读取</button><input type="file" hidden accept=".txt,text/plain" />'}
        </div>
      </div>
      <div class="field-hint" data-result role="status"></div>
    </div>
    <div class="modal-foot">
      <button type="button" class="btn" data-owner="cancel">取消</button>
      <button type="button" class="btn btn-primary" data-owner="confirm">${exporting ? '生成恢复码' : '确认找回'}</button>
    </div>
  </section>`;
  const get = <T extends HTMLElement = HTMLElement>(selector: string) => mask.querySelector<T>(selector)!;
  const proof = get<HTMLInputElement>('#owner-proof');
  const confirm = get<HTMLButtonElement>('[data-owner="confirm"]');
  const cancel = get<HTMLButtonElement>('[data-owner="cancel"]');
  const status = get('[data-result]');
  const title = get('[data-room-name]');
  const toggle = get('[data-owner="show"]');
  let busy = false;
  let candidate = '';
  let complete = false;

  function hint(message: string, warn = false) {
    status.classList.toggle('recovery-warn', warn);
    status.textContent = message;
  }

  function inspect() {
    title.textContent = channel;
    if (code) {
      title.textContent += ' · 房间 ' + code;
      hint('每个房间单独备份。生成新码后，这间房之前的恢复码会失效。');
      return;
    }
    const parsed = parseRecoveryCode(proof.value);
    confirm.disabled = busy || parsed?.channel !== appChannel();
    if (!parsed) {
      hint(proof.value ? '恢复码格式不完整。请检查是否误填了邀请房号。' : '请粘贴完整恢复码，或选择备份时下载的文本文件。', !!proof.value);
    } else if (parsed.channel !== appChannel()) {
      hint('此码属于' + (parsed.channel === 'beta' ? '测试服' : '正式服') + '，请先切换服务器。', true);
    } else {
      title.textContent += ' · 房间 ' + parsed.code;
      hint('将找回房间 ' + parsed.code + '。请核对房号，找回后重新备份。');
    }
  }

  function finish(message?: string) {
    proof.value = candidate = '';
    mask.remove();
    done(message);
  }

  async function submit() {
    if (busy || complete || confirm.disabled) return;
    busy = true;
    confirm.disabled = cancel.disabled = true;
    proof.readOnly = true;
    hint(code ? '正在生成…' : '正在核对房主身份…');
    try {
      if (code) {
        candidate ||= newRecoveryCode(code);
        await backUpOwner(candidate);
        proof.value = candidate;
        get('[data-secret]').hidden = false;
        confirm.hidden = true;
        complete = true;
        cancel.textContent = '完成';
        hint('恢复码仅可使用一次。关闭前请复制或下载，普通进度不含恢复码。');
        get('[data-owner="save"]').focus();
      } else {
        const room = await recoverOwner(proof.value);
        finish('已找回 ' + room.code + '，' + (room.archived ? '请在「已归档」中恢复原房。' : '可以回原席了。') + '请重新备份恢复码。');
      }
    } catch (err) {
      hint(err instanceof Error ? err.message : '操作未完成，请重新核对。', true);
    } finally {
      busy = false;
      cancel.disabled = false;
      confirm.disabled = complete || (!code && parseRecoveryCode(proof.value)?.channel !== appChannel());
      proof.readOnly = exporting;
    }
  }

  if (!code) {
    const file = get<HTMLInputElement>('input[type=file]');
    proof.addEventListener('input', inspect);
    file.onchange = async () => {
      const selected = file.files?.[0];
      file.value = '';
      if (!selected || busy) return;
      proof.value = '';
      inspect();
      if (selected.size > 256) { hint('请选择备份时下载的恢复码文本文件。', true); return; }
      try {
        const text = await selected.text();
        if (busy || !mask.isConnected) return;
        if (!parseRecoveryCode(text)) { hint('文件里没有有效的房主恢复码。', true); return; }
        proof.value = text.trim();
        inspect();
      } catch { hint('读取失败，请打开文本文件，手动复制恢复码。', true); }
    };
  }

  mask.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Escape' && !busy) { e.preventDefault(); finish(); }
    else cycleDialogTab(mask, e);
  });
  mask.addEventListener('click', async e => {
    if (busy) return;
    const action = (e.target as HTMLElement).closest<HTMLElement>('[data-owner]')?.dataset.owner;
    if (action === 'cancel') finish();
    if (action === 'confirm') void submit();
    if (action === 'show') {
      proof.type = proof.type === 'password' ? 'text' : 'password';
      toggle.textContent = proof.type === 'text' ? '隐藏' : '显示';
      proof.focus();
      proof.select();
    }
    if (action === 'load') get<HTMLInputElement>('input[type=file]').click();
    if (action === 'copy' && complete) {
      if (await copyText(proof.value) === 'ok') hint('已复制。请保存到私密位置。');
      else { proof.type = 'text'; toggle.textContent = '隐藏'; proof.select(); hint('请选择并手动复制恢复码。'); }
    }
    if (action === 'save' && complete) {
      try {
        downloadText(proof.value, '房主恢复码-' + channel + '-' + code + '.txt');
        hint('请确认文件已下载。文件内含私密恢复码，不要分享。');
      } catch { hint('下载失败，请使用「复制恢复码」。', true); }
    }
  });
  inspect();
  document.body.append(mask);
  (exporting ? confirm : proof).focus();
}
