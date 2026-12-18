export interface ImageInspectResult {
  width: number;
  height: number;
  fileName: string;
  sizeBytes: number;
}

export interface MediaInspectResult {
  durationSec: number;
  width?: number;
  height?: number;
  fileName: string;
  sizeBytes: number;
}

export interface TextOrPdfInspectResult {
  kind: 'text' | 'pdf';
  fileName: string;
  sizeBytes: number;
  textContent?: string;
  estimatedPages?: number | null;
  note?: string;
}

export async function inspectImageFile(file: File): Promise<ImageInspectResult> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const dims = await new Promise<{ width: number; height: number }>((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        resolve({
          width: img.naturalWidth || img.width,
          height: img.naturalHeight || img.height,
        });
      };
      img.onerror = () => reject(new Error('无法读取该图片分辨率'));
      img.src = objectUrl;
    });
    return {
      width: dims.width,
      height: dims.height,
      fileName: file.name,
      sizeBytes: file.size,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function inspectMediaFile(
  file: File,
  kind: 'audio' | 'video',
): Promise<MediaInspectResult> {
  const objectUrl = URL.createObjectURL(file);
  const el = document.createElement(kind);
  el.preload = 'metadata';

  try {
    const meta = await new Promise<{ durationSec: number; width?: number; height?: number }>(
      (resolve, reject) => {
        const timer = window.setTimeout(() => {
          reject(new Error('读取媒体元信息超时'));
        }, 5000);

        el.onloadedmetadata = () => {
          window.clearTimeout(timer);
          const duration = Number.isFinite(el.duration) ? Math.max(1, Math.round(el.duration)) : 0;
          if (kind === 'video') {
            const videoEl = el as HTMLVideoElement;
            resolve({
              durationSec: duration,
              width: videoEl.videoWidth || undefined,
              height: videoEl.videoHeight || undefined,
            });
          } else {
            resolve({ durationSec: duration });
          }
        };

        el.onerror = () => {
          window.clearTimeout(timer);
          reject(new Error(`浏览器不支持读取该${kind === 'audio' ? '音频' : '视频'}格式`));
        };

        el.src = objectUrl;
      },
    );

    return {
      ...meta,
      fileName: file.name,
      sizeBytes: file.size,
    };
  } finally {
    el.removeAttribute('src');
    el.load();
    URL.revokeObjectURL(objectUrl);
  }
}

export async function inspectTextOrPdfFile(file: File): Promise<TextOrPdfInspectResult> {
  const lower = file.name.toLowerCase();
  const isPdf = lower.endsWith('.pdf') || file.type === 'application/pdf';

  if (isPdf) {
    const buffer = await file.arrayBuffer();
    // Lightweight client-side page dictionary scan without shipping multi-MB pdf.js
    const bytes = new Uint8Array(buffer);
    const chunkLimit = Math.min(bytes.length, 24 * 1024 * 1024);
    const decoder = new TextDecoder('latin1');
    const raw = decoder.decode(bytes.subarray(0, chunkLimit));
    const matches = raw.match(/\/Type\s*\/Page\b(?!s)/g);
    const estimatedPages = matches && matches.length > 0 ? matches.length : null;
    return {
      kind: 'pdf',
      fileName: file.name,
      sizeBytes: file.size,
      estimatedPages,
      note: estimatedPages
        ? `本地轻量扫描估测约 ${estimatedPages} 页`
        : '加密或压缩对象流 PDF，请手动填写页数',
    };
  }

  const textContent = await file.text();
  return {
    kind: 'text',
    fileName: file.name,
    sizeBytes: file.size,
    textContent: textContent.slice(0, 300_000),
    note:
      textContent.length > 300_000
        ? `已截断前 300,000 字符用于实时测算（原文件 ${textContent.length.toLocaleString()} 字符）`
        : undefined,
  };
}
