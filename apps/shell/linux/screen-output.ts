// 画面を持つエディタが端末（機械の 2 本目のシリアル回線）へ出したバイト列をためて、文字列にして渡す。
// エディタが終わると、機械の中の係が終わりの印（\002PQ-END\003）を流す。印は出力に混ぜず、終わったことだけを覚える

/**
 * 終わりの印。エディタは、制御文字 \002 をそのまま出力しない（ファイルにあっても ^B と描く）。
 * 印に改行は入れない（端末の設定によっては、改行が別の並びに変わって届く）
 */
const MARK_START = 0x02;
const MARK_END = 0x03;
const END_MARK = [MARK_START, ...Array.from('PQ-END', (char) => char.charCodeAt(0)), MARK_END];

export class ScreenOutput {
  private bytes: number[] = [];
  private readonly decoder = new TextDecoder();
  /** 受け取ったバイト数（出力が続いているかどうかを見るのに使う） */
  received = 0;
  /** エディタが自分で終わった（終わりの印が届いた） */
  finished = false;
  /** エディタが終わった（自分で終わった・途中で止められた）。以後の出力は受け取らない */
  ended = false;

  push(byte: number): void {
    if (this.ended) return;
    this.bytes.push(byte);
    this.received += 1;
    if (byte !== MARK_END || !this.endsWithMark()) return;
    this.bytes.length -= END_MARK.length;
    this.finished = true;
    this.ended = true;
  }

  /** 途中で止められたものとして終える */
  end(): void {
    this.ended = true;
  }

  /** ためた出力を取り出す。終わりの印の途中かもしれない末尾は、続きが届くまで残す。文字の途中で切れたバイトは、次に続きと合わせて渡す */
  take(): string {
    const start = this.ended ? -1 : this.bytes.lastIndexOf(MARK_START);
    const held = start >= 0 && this.bytes.length - start < END_MARK.length ? this.bytes.splice(start) : [];
    const text = this.decoder.decode(Uint8Array.from(this.bytes), { stream: true });
    this.bytes = held;
    return text;
  }

  private endsWithMark(): boolean {
    const offset = this.bytes.length - END_MARK.length;
    return offset >= 0 && END_MARK.every((byte, index) => this.bytes[offset + index] === byte);
  }
}
