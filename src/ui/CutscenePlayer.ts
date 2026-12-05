export type CutsceneResult = 'ended' | 'skipped' | 'unavailable';

/**
 * Plays optional HTML5 video cutscenes. Missing or unreadable files are treated
 * as "unavailable", so the game continues without interruption.
 */
export class CutscenePlayer {
  private readonly root: HTMLElement;
  private readonly video: HTMLVideoElement;
  private readonly skipButton: HTMLButtonElement;
  private readonly caption: HTMLElement;
  private activeCleanup: (() => void) | null = null;

  constructor() {
    this.root = document.getElementById('cutscene') as HTMLElement;
    this.video = document.getElementById('cutscene-video') as HTMLVideoElement;
    this.skipButton = document.getElementById('cutscene-skip') as HTMLButtonElement;
    this.caption = document.getElementById('cutscene-caption') as HTMLElement;
  }

  async isAvailable(src: string): Promise<boolean> {
    if (!src) return false;
    if (src.startsWith('data:video/')) return true;
    try {
      const response = await fetch(src, { method: 'HEAD' });
      if (!response.ok) return false;
      const type = (response.headers.get('content-type') ?? '').toLowerCase();
      return type.startsWith('video/') || type.includes('mp4') || type.includes('webm');
    } catch {
      return false;
    }
  }

  async play(src: string, caption = ''): Promise<CutsceneResult> {
    if (!(await this.isAvailable(src))) return 'unavailable';

    return new Promise<CutsceneResult>((resolve) => {
      let finished = false;
      let timeout = 0;
      const cleanup = (): void => {
        if (finished) return;
        finished = true;
        this.activeCleanup = null;
        this.video.pause();
        this.video.removeAttribute('src');
        this.video.load();
        this.root.classList.add('hidden');
        this.skipButton.removeEventListener('click', onSkip);
        window.removeEventListener('keydown', onKeyDown, true);
        this.video.removeEventListener('ended', onEnded);
        this.video.removeEventListener('error', onError);
        window.clearTimeout(timeout);
        resolve('skipped');
      };
      const finish = (result: CutsceneResult): void => {
        if (finished) return;
        finished = true;
        this.activeCleanup = null;
        this.video.pause();
        this.video.removeAttribute('src');
        this.video.load();
        this.root.classList.add('hidden');
        this.skipButton.removeEventListener('click', onSkip);
        window.removeEventListener('keydown', onKeyDown, true);
        this.video.removeEventListener('ended', onEnded);
        this.video.removeEventListener('error', onError);
        window.clearTimeout(timeout);
        resolve(result);
      };
      const onSkip = (): void => finish('skipped');
      const onEnded = (): void => finish('ended');
      const onError = (): void => finish('unavailable');
      const onKeyDown = (event: KeyboardEvent): void => {
        if (event.code === 'Escape' || event.code === 'Enter' || event.code === 'Space') {
          event.preventDefault();
          event.stopImmediatePropagation();
          finish('skipped');
        }
      };

      this.activeCleanup = cleanup;
      this.caption.textContent = caption;
      this.caption.style.display = caption ? 'block' : 'none';
      this.video.src = src;
      this.root.classList.remove('hidden');
      this.video.currentTime = 0;
      this.video.muted = false;
      this.skipButton.addEventListener('click', onSkip);
      window.addEventListener('keydown', onKeyDown, true);
      this.video.addEventListener('ended', onEnded);
      this.video.addEventListener('error', onError);
      timeout = window.setTimeout(() => {
        if (this.video.readyState < 2 || this.video.paused) finish('unavailable');
      }, 12000);

      void this.video
        .play()
        .catch(() => {
          // A blocked autoplay should not stop the game; try muted once.
          this.video.muted = true;
          void this.video.play().catch(() => finish('unavailable'));
        });
    });
  }

  abort(): void {
    this.activeCleanup?.();
  }
}
