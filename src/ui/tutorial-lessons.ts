const LESSON_IDS = [1, 2, 3, 4] as const;
export type TutorialLesson = typeof LESSON_IDS[number];

export const TUTORIAL_LESSONS = {
  1: { name: '攻下第一座城', summary: '选兵、移动、攻击，最后接管敌城。' },
  2: { name: '守住渡口', summary: '用民兵挡住桥头，给弓手留出射击位置。' },
  3: { name: '守住补给', summary: '长枪兵顶住，两个弓手在射程边上拉扯。' },
  4: { name: '别硬拼', summary: '骑士会还手，用弩兵在射程外拆掉它。' },
} satisfies Record<TutorialLesson, { name: string; summary: string }>;

export function parseTutorialLesson(value: string | null | undefined): TutorialLesson | undefined {
  return LESSON_IDS.find((id) => String(id) === value);
}

export function openTutorialPicker(host: HTMLElement, start: (lesson: TutorialLesson) => void): void {
  const doc = host.ownerDocument;
  if (doc.querySelector('.tutorial-picker')) return;
  const title = host.querySelector<HTMLElement>('.title-screen');
  const previousFocus = doc.activeElement as HTMLElement | null;
  const mask = doc.createElement('div');
  mask.className = 'modal-mask tutorial-picker';
  const rows = LESSON_IDS.map((id) => {
    const lesson = TUTORIAL_LESSONS[id];
    return `<button type="button" class="book-row" data-tutorial-lesson="${id}">
      <b>${id}. ${lesson.name}</b><span>${lesson.summary}</span>
    </button>`;
  }).join('');
  mask.innerHTML = `
    <div class="modal modal-narrow" role="dialog" aria-modal="true" aria-labelledby="tutorial-picker-title">
      <div class="modal-head"><h2 id="tutorial-picker-title">新手教程</h2></div>
      <div class="modal-body"><div class="book-list">${rows}</div></div>
      <div class="modal-foot"><button class="btn" type="button" data-tutorial-close>返回</button></div>
    </div>`;
  const buttons = [...mask.querySelectorAll<HTMLButtonElement>('button')];
  const first = buttons[0]!;
  const last = buttons[buttons.length - 1]!;
  const close = () => {
    mask.remove();
    if (title) title.inert = false;
    previousFocus?.focus();
  };
  mask.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    if (target === mask || target.closest('[data-tutorial-close]')) {
      close();
      return;
    }
    const lesson = parseTutorialLesson(target.closest<HTMLElement>('[data-tutorial-lesson]')?.dataset.tutorialLesson);
    if (!lesson) return;
    close();
    start(lesson);
  });
  mask.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      close();
    }
    if (event.key !== 'Tab') return;
    if (event.shiftKey && doc.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && doc.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });
  if (title) title.inert = true;
  host.appendChild(mask);
  first.focus();
}
