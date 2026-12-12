import { sound } from '../core/audio.js';

export class CutscenePlayer {
  constructor() {
    this.slides = [];
    this.idx = 0;
    this.onComplete = null;
    this.typingTimer = null;
    this.fullText = '';
    this.isTyping = false;

    this.elScreen = document.getElementById('screen-cutscene');
    this.elPortrait = document.getElementById('cutscene-portrait');
    this.elSpeaker = document.getElementById('cutscene-speaker');
    this.elChapter = document.getElementById('cutscene-chapter');
    this.elText = document.getElementById('cutscene-text');

    document.getElementById('btn-cutscene-next').addEventListener('click', () => this.advance());
    document.getElementById('btn-cutscene-skip').addEventListener('click', () => this.finish());
    this.elScreen.addEventListener('click', (e) => {
      if (e.target.tagName !== 'BUTTON') this.advance();
    });
    window.addEventListener('keydown', (e) => {
      if (!this.elScreen.classList.contains('active')) return;
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        this.advance();
      }
    });
  }

  play(slides, onComplete) {
    this.slides = slides || [];
    this.idx = 0;
    this.onComplete = onComplete;
    if (this.slides.length === 0) {
      this.finish();
      return;
    }
    this.elScreen.classList.add('active');
    this.showSlide();
  }

  showSlide() {
    const s = this.slides[this.idx];
    this.elSpeaker.textContent = s.speaker;
    this.elChapter.textContent = s.chapter;
    this.elPortrait.src = s.portrait;
    this.fullText = s.text;
    this.elText.textContent = '';
    this.isTyping = true;

    if (this.typingTimer) clearInterval(this.typingTimer);
    let i = 0;
    this.typingTimer = setInterval(() => {
      i++;
      this.elText.textContent = this.fullText.slice(0, i);
      if (i % 3 === 0) sound.tone(540 + (i % 5) * 40, 0.03, 'sine', 0.03);
      if (i >= this.fullText.length) {
        clearInterval(this.typingTimer);
        this.typingTimer = null;
        this.isTyping = false;
      }
    }, 24);
  }

  advance() {
    if (this.isTyping) {
      if (this.typingTimer) clearInterval(this.typingTimer);
      this.elText.textContent = this.fullText;
      this.isTyping = false;
      return;
    }
    this.idx++;
    if (this.idx >= this.slides.length) {
      this.finish();
    } else {
      this.showSlide();
    }
  }

  finish() {
    if (this.typingTimer) clearInterval(this.typingTimer);
    this.elScreen.classList.remove('active');
    const cb = this.onComplete;
    this.onComplete = null;
    cb?.();
  }
}
