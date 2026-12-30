export class Time {
  private previousTime = 0;
  private currentTime = 0;
  private _deltaTime = 0;
  private _elapsed = 0;
  private _timeScale = 1;

  update(): void {
    this.currentTime = performance.now();
    const rawDelta = (this.currentTime - this.previousTime) / 1000;
    this.previousTime = this.currentTime;
    this._deltaTime = Math.min(rawDelta, 0.1) * this._timeScale;
    this._elapsed += this._deltaTime;
  }

  get deltaTime(): number {
    return this._deltaTime;
  }

  get elapsed(): number {
    return this._elapsed;
  }

  get timeScale(): number {
    return this._timeScale;
  }

  set timeScale(v: number) {
    this._timeScale = v;
  }
}
