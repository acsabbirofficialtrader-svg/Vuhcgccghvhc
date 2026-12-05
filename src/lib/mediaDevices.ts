export async function requestAudioInputStream(preferredDeviceId?: string): Promise<MediaStream> {
  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
    throw new Error('Browser media devices API is unavailable.');
  }

  const attempts: MediaStreamConstraints[] = [];
  if (preferredDeviceId && preferredDeviceId !== 'default') {
    attempts.push({
      audio: {
        deviceId: { ideal: preferredDeviceId },
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
  }
  attempts.push({
    audio: {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });
  attempts.push({ audio: true });

  let lastErr: unknown;
  for (const constraints of attempts) {
    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch (err) {
      lastErr = err;
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
        throw err;
      }
    }
  }

  // Fallback: enumerate physical audioinput devices and try each non-default deviceId explicitly
  try {
    if (typeof navigator.mediaDevices.enumerateDevices === 'function') {
      const allDevices = await navigator.mediaDevices.enumerateDevices();
      const audioInputs = allDevices.filter(
        (d) => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default' && d.deviceId !== preferredDeviceId
      );
      for (const dev of audioInputs) {
        try {
          return await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: dev.deviceId } } });
        } catch (err) {
          lastErr = err;
        }
      }
    }
  } catch {
    // ignore enumerateDevices failure
  }

  throw lastErr;
}

export async function requestCameraStream(facing: 'user' | 'environment'): Promise<MediaStream> {
  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
    throw new Error('Browser camera API is unavailable.');
  }

  const altFacing = facing === 'environment' ? 'user' : 'environment';
  const attempts: MediaStreamConstraints[] = [
    {
      video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    },
    {
      video: { facingMode: { ideal: altFacing } },
      audio: false,
    },
    { video: true, audio: false },
  ];

  let lastErr: unknown;
  for (const constraints of attempts) {
    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch (err) {
      lastErr = err;
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
        throw err;
      }
    }
  }
  throw lastErr;
}

export function createSilentAudioStream(ctx: AudioContext): MediaStream {
  const dest = ctx.createMediaStreamDestination();
  const gain = ctx.createGain();
  gain.gain.value = 0;
  const osc = ctx.createOscillator();
  osc.connect(gain);
  gain.connect(dest);
  try {
    osc.start();
  } catch {
    // ignore
  }
  return dest.stream;
}

export function formatMediaDeviceError(err: unknown, kind: 'mic' | 'camera', isBn = true): string {
  const name = err instanceof Error ? err.name : '';
  const raw = err instanceof Error ? err.message : String(err || '');
  const lower = raw.toLowerCase();

  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || lower.includes('permission')) {
    return kind === 'camera'
      ? isBn
        ? 'ক্যামেরা ব্যবহারের অনুমতি দিন।'
        : 'Camera permission was denied.'
      : isBn
        ? 'মাইক্রোফোন ব্যবহারের অনুমতি দিন।'
        : 'Microphone permission was denied.';
  }

  if (
    name === 'NotFoundError' ||
    name === 'DevicesNotFoundError' ||
    name === 'OverconstrainedError' ||
    lower.includes('requested device not found') ||
    lower.includes('device not found')
  ) {
    return kind === 'camera'
      ? isBn
        ? 'এই ব্রাউজারে কোনো সক্রিয় ক্যামেরা পাওয়া যায়নি।'
        : 'No active camera device was found in this browser.'
      : isBn
        ? 'এই ব্রাউজার বা ডিভাইসে সক্রিয় মাইক্রোফোন পাওয়া যাচ্ছে না। মোবাইল বা আসল ব্রাউজার ট্যাব থেকে মাইক্রোফোন চালু করুন, অথবা সরাসরি টাইপ করে ব্যবহার করুন।'
        : 'No active microphone is exposed in this browser session. Open in a full browser tab with a mic enabled, or type directly.';
  }

  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return kind === 'camera'
      ? isBn
        ? 'ক্যামেরাটি অন্য কোনো অ্যাপ ব্যবহার করছে। সেটি বন্ধ করে আবার চেষ্টা করুন।'
        : 'Camera is currently in use by another app.'
      : isBn
        ? 'মাইক্রোফোনটি অন্য কোনো অ্যাপ ব্যবহার করছে। সেটি বন্ধ করে আবার চেষ্টা করুন।'
        : 'Microphone is currently in use by another app.';
  }

  return raw || (isBn ? 'ডিভাইস চালু করা যায়নি।' : 'Unable to access media device.');
}
