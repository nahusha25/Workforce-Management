/**
 * Sample high-accuracy GPS readings over a short window and resolve with the
 * lowest-accuracy (most precise) fix.
 */
export function sampleBestGpsPosition({
  targetAccuracy = 15,
  maxDurationMs = 8000,
  timeoutMs = 15000,
  onUpdate,
} = {}) {
  let watchId = null;
  let maxTimer = null;
  let settled = false;
  let bestFix = null;
  let samplesCount = 0;
  let resolveFn = null;
  let rejectFn = null;

  const cleanup = () => {
    if (watchId !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchId);
      watchId = null;
    }
    if (maxTimer !== null) {
      clearTimeout(maxTimer);
      maxTimer = null;
    }
  };

  const finishResolve = (fix) => {
    if (settled) return;
    settled = true;
    cleanup();
    resolveFn?.(fix);
  };

  const finishReject = (err) => {
    if (settled) return;
    settled = true;
    cleanup();
    rejectFn?.(err);
  };

  const mapGeoError = (err) => {
    if (!err) return new Error('Unable to retrieve GPS location.');
    if (err.code === 1) {
      return new Error('Location permission denied. Please allow location access in your browser.');
    }
    if (err.code === 2) {
      return new Error('GPS signal unavailable. Please enable device location or step outdoors.');
    }
    if (err.code === 3) {
      return new Error('GPS lock timed out. Please step outdoors and retry.');
    }
    return new Error(err.message || 'Unable to retrieve GPS location.');
  };

  const promise = new Promise((resolve, reject) => {
    resolveFn = resolve;
    rejectFn = reject;

    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      finishReject(
        new Error('GPS requires HTTPS or http://localhost (insecure HTTP origin blocked by browser).')
      );
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      finishReject(new Error('Geolocation is not supported by your browser.'));
      return;
    }

    const startTime = Date.now();

    maxTimer = setTimeout(() => {
      if (bestFix) {
        finishResolve(bestFix);
      } else {
        finishReject(new Error('GPS lock timed out. Please step outdoors and retry.'));
      }
    }, maxDurationMs);

    watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (settled) return;
        samplesCount += 1;
        const fix = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracy: Math.round(pos.coords.accuracy || 999),
          elapsedMs: Date.now() - startTime,
          samplesCount,
        };

        if (!bestFix || fix.accuracy < bestFix.accuracy) {
          bestFix = fix;
        }

        onUpdate?.({ ...bestFix, samplesCount });

        if (bestFix.accuracy <= targetAccuracy) {
          finishResolve(bestFix);
        }
      },
      (err) => {
        if (settled) return;
        if (bestFix) {
          finishResolve(bestFix);
        } else {
          finishReject(mapGeoError(err));
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: timeoutMs,
      }
    );
  });

  return {
    promise,
    useBestNow: () => {
      if (bestFix) finishResolve(bestFix);
    },
    cancel: () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolveFn?.(null);
    },
  };
}

/**
 * Parse "lat, lng" or Google Maps URLs containing "@lat,lng" / "?q=lat,lng".
 */
export function parseGoogleMapsCoordinates(rawInput) {
  const text = String(rawInput || '').trim();
  if (!text) return null;

  const atMatch = text.match(/@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/);
  const queryMatch = text.match(/[?&](?:q|ll)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/);
  const plainMatch = text.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);

  const match = atMatch || queryMatch || plainMatch;
  if (!match) return null;

  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (Number.isNaN(lat) || Number.isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return null;
  }
  return {
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
  };
}
