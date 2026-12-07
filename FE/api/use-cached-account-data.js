import { useEffect, useState } from "react";

export function useCachedAccountData(requests, path, onData) {
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    requests.read(path).then(data => {
      if (!active) return;
      setResult({ requests, path, attempt, data });
      onData?.(data);
    }, error => {
      if (active) setResult({ requests, path, attempt, error: error.message });
    });
    return () => { active = false; };
  }, [requests, path, attempt, onData]);
  const current = result?.requests === requests && result.path === path && result.attempt === attempt ? result : null;
  return { data: current?.data ?? requests.peek(path), error: current?.error, retry: () => setAttempt(value => value + 1) };
}
