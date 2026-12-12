import { useCallback, useEffect, useRef, useState } from 'react';
import { strudelRuntime, type RuntimeStatus } from '../engine/strudelRuntime';

export interface UseRuntimeOptions {
  earliestPendingUntilCycle?: number | null;
  onMaturePendingCells?: (cycleNow: number) => void;
  onStop?: () => void;
}

export function useRuntime(
  compiledCode: string,
  customCodeOverride: string | null,
  masterGain = 0.9,
  options?: UseRuntimeOptions,
) {
  const [runtimeStatus, setRuntimeStatus] = useState<RuntimeStatus>(() => strudelRuntime.getStatus());
  const [cycleNow, setCycleNow] = useState(0);
  const [evalError, setEvalError] = useState<string | null>(null);

  const earliestPendingRef = useRef<number | null>(options?.earliestPendingUntilCycle ?? null);
  earliestPendingRef.current = options?.earliestPendingUntilCycle ?? null;

  const onMaturePendingRef = useRef(options?.onMaturePendingCells);
  onMaturePendingRef.current = options?.onMaturePendingCells;

  const onStopRef = useRef(options?.onStop);
  onStopRef.current = options?.onStop;

  // Sync output-stage masterGain without triggering pattern re-evaluation (G13 Option 1)
  useEffect(() => {
    strudelRuntime.setMasterGain(masterGain);
  }, [masterGain]);

  // Subscribe to Strudel runtime status
  useEffect(() => {
    return strudelRuntime.subscribe(setRuntimeStatus);
  }, []);

  // Live throttled re-evaluation whenever pattern/knobs change during playback
  useEffect(() => {
    if (!runtimeStatus.playing) return;
    if (customCodeOverride !== null) return;
    strudelRuntime.updatePatternLive(compiledCode, (res) => {
      setEvalError(res.ok ? null : res.error || 'Evaluation error');
    });
  }, [compiledCode, runtimeStatus.playing, customCodeOverride]);

  // Quantized Playhead clock sync (~16 Hz buckets) + unquantized pending-cell maturation check
  const lastBucketRef = useRef(-1);
  useEffect(() => {
    if (!runtimeStatus.playing) {
      lastBucketRef.current = -1;
      setCycleNow(0);
      return;
    }
    let raf = 0;
    const tick = () => {
      const now = strudelRuntime.getCycleNow();
      const earliest = earliestPendingRef.current;
      if (earliest !== null && now >= earliest) {
        onMaturePendingRef.current?.(now);
      }
      const bucket = Math.floor(Math.max(0, now) * 32);
      if (bucket !== lastBucketRef.current) {
        lastBucketRef.current = bucket;
        setCycleNow(now);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [runtimeStatus.playing]);

  const handleTogglePlay = useCallback(async () => {
    if (runtimeStatus.playing) {
      strudelRuntime.stop();
      onStopRef.current?.();
      return;
    }
    const res = await strudelRuntime.playCode(compiledCode);
    setEvalError(res.ok ? null : res.error || 'Evaluation error');
  }, [runtimeStatus.playing, compiledCode]);

  const handleHush = useCallback(() => {
    strudelRuntime.stop();
    onStopRef.current?.();
  }, []);

  const handleEvalCustomNow = useCallback(() => {
    const code = customCodeOverride ?? compiledCode;
    void strudelRuntime.playCode(code).then((res) => {
      setEvalError(res.ok ? null : res.error || 'Evaluation error');
    });
  }, [compiledCode, customCodeOverride]);

  return {
    runtimeStatus,
    cycleNow,
    evalError,
    setEvalError,
    handleTogglePlay,
    handleHush,
    handleEvalCustomNow,
  };
}
