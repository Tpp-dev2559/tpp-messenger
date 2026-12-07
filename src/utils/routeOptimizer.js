import {
  fetchOsrmRoadDistanceKm,
  findLocationByName,
  hasValidCoordinates,
} from './helpers'

function toRadians(deg) {
  return (deg * Math.PI) / 180
}

/**
 * Computes straight-line Haversine distance in kilometers between two locations.
 */
export function calculateHaversineKm(locA, locB) {
  if (!hasValidCoordinates(locA) || !hasValidCoordinates(locB)) {
    return null
  }
  const lat1 = Number(locA.lat)
  const lon1 = Number(locA.lng)
  const lat2 = Number(locB.lat)
  const lon2 = Number(locB.lng)

  if (lat1 === lat2 && lon1 === lon2) return 0

  const R = 6371
  const dLat = toRadians(lat2 - lat1)
  const dLon = toRadians(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return R * c
}

/**
 * Identifies return-to-company-base stops that should stay anchored at the end.
 */
export function isReturnToBaseStop(stop) {
  const dest = (stop?.destination || '').trim()
  return dest.toUpperCase() === 'TPP' || dest.includes('กลับบริษัท')
}

/**
 * Calculates distance_km for a single origin -> destination leg using OSRM,
 * falling back to Haversine if OSRM is unavailable.
 */
export async function calculateLegDistanceKm(
  originName,
  destName,
  locations,
  fallbackDistance = '',
) {
  const originLoc = findLocationByName(originName, locations)
  const destLoc = findLocationByName(destName, locations)

  if (!hasValidCoordinates(originLoc) || !hasValidCoordinates(destLoc)) {
    return fallbackDistance
  }

  try {
    return await fetchOsrmRoadDistanceKm(originLoc, destLoc)
  } catch {
    const haversine = calculateHaversineKm(originLoc, destLoc)
    return haversine !== null ? haversine.toFixed(1) : fallbackDistance
  }
}

/**
 * Re-assigns sequential stop_order (1, 2, ...), chains origins from previous destination
 * (starting from baseOrigin for stop 1), and recalculates distance_km for each affected leg.
 */
export async function rechainAndRecalculateStops(
  orderedStops,
  locations,
  { baseOrigin = 'TPP', preserveCompleted = false } = {},
) {
  const updated = orderedStops.map((stop, idx) => ({
    ...stop,
    stop_order: idx + 1,
  }))

  // Determine chained origin per stop
  for (let i = 0; i < updated.length; i += 1) {
    if (preserveCompleted && updated[i].status === 'completed') {
      continue
    }
    const chainedOrigin =
      i === 0 ? baseOrigin : (updated[i - 1].destination || '').trim()
    updated[i].origin = chainedOrigin
  }

  // Recalculate leg distances concurrently (skipping locked completed stops)
  await Promise.all(
    updated.map(async (stop, i) => {
      if (preserveCompleted && stop.status === 'completed') return
      if (!(stop.origin || '').trim() || !(stop.destination || '').trim()) return

      const nextKm = await calculateLegDistanceKm(
        stop.origin,
        stop.destination,
        locations,
        stop.distance_km,
      )
      updated[i].distance_km = nextKm
    }),
  )

  return updated
}

/**
 * Fetches an N x N driving distance matrix (in km) from OSRM Table API.
 * Returns null if fewer than 2 points have coordinates or OSRM fails.
 */
async function fetchOsrmTableMatrixKm(coordsList) {
  if (!Array.isArray(coordsList) || coordsList.length < 2) return null
  if (coordsList.some((loc) => !hasValidCoordinates(loc))) return null

  try {
    const coordsParam = coordsList
      .map((loc) => `${Number(loc.lng)},${Number(loc.lat)}`)
      .join(';')
    const url = `https://router.project-osrm.org/table/v1/driving/${coordsParam}?annotations=distance`
    const response = await fetch(url)
    if (!response.ok) return null
    const data = await response.json()
    if (data.code !== 'Ok' || !Array.isArray(data.distances)) return null
    return data.distances
  } catch {
    return null
  }
}

/**
 * Optimizes pending stop sequence via Greedy Nearest-Neighbor using OSRM matrix distances
 * (or Haversine coordinates fallback):
 * - Completed stops stay locked at top in actual completion order (when preserveCompleted=true).
 * - Trailing return-to-base stops (destination === 'TPP' or containing 'กลับบริษัท') stay anchored at the end.
 * - Re-chains origins and recalculates leg distances for the resulting order.
 */
export async function optimizeRouteOrder(
  stops,
  locations,
  { baseOrigin = 'TPP', preserveCompleted = false } = {},
) {
  if (!Array.isArray(stops) || stops.length <= 1) {
    return rechainAndRecalculateStops(stops || [], locations, {
      baseOrigin,
      preserveCompleted,
    })
  }

  const completedStops = preserveCompleted
    ? stops
        .filter((s) => s.status === 'completed')
        .sort((a, b) => {
          const timeA = a.completed_at ? new Date(a.completed_at).getTime() : 0
          const timeB = b.completed_at ? new Date(b.completed_at).getTime() : 0
          if (timeA !== timeB) return timeA - timeB
          return (a.stop_order ?? 0) - (b.stop_order ?? 0)
        })
    : []

  const pendingStops = preserveCompleted
    ? stops.filter((s) => s.status !== 'completed')
    : [...stops]

  if (pendingStops.length <= 1) {
    return rechainAndRecalculateStops([...completedStops, ...pendingStops], locations, {
      baseOrigin,
      preserveCompleted,
    })
  }

  // Anchor return-to-base stop at the very end if present as the last stop
  let anchoredTail = null
  const candidates = [...pendingStops]
  if (isReturnToBaseStop(candidates[candidates.length - 1])) {
    anchoredTail = candidates.pop()
  }

  if (candidates.length > 1) {
    const startName =
      completedStops.length > 0
        ? completedStops[completedStops.length - 1].destination || baseOrigin
        : baseOrigin
    const startLoc = findLocationByName(startName, locations)
    const candidateLocs = candidates.map((s) =>
      findLocationByName(s.destination, locations),
    )

    // Pre-fetch single OSRM Table matrix for all geocoded nodes
    const validNodes = []
    const nodeIndexByKey = new Map()

    if (hasValidCoordinates(startLoc)) {
      nodeIndexByKey.set('start', validNodes.length)
      validNodes.push(startLoc)
    }
    candidateLocs.forEach((loc, idx) => {
      if (hasValidCoordinates(loc)) {
        nodeIndexByKey.set(`cand-${idx}`, validNodes.length)
        validNodes.push(loc)
      }
    })

    const osrmMatrix = await fetchOsrmTableMatrixKm(validNodes)

    const getDistanceKm = (fromKey, fromLoc, toKey, toLoc) => {
      const i = nodeIndexByKey.get(fromKey)
      const j = nodeIndexByKey.get(toKey)
      if (
        osrmMatrix &&
        i !== undefined &&
        j !== undefined &&
        osrmMatrix[i]?.[j] !== null &&
        osrmMatrix[i]?.[j] !== undefined &&
        Number.isFinite(Number(osrmMatrix[i][j]))
      ) {
        return Number(osrmMatrix[i][j]) / 1000
      }
      const haversine = calculateHaversineKm(fromLoc, toLoc)
      return haversine !== null ? haversine : Number.POSITIVE_INFINITY
    }

    const remainingIndices = candidates.map((_, idx) => idx)
    const sortedCandidates = []
    let currentKey = 'start'
    let currentLoc = startLoc

    while (remainingIndices.length > 0) {
      let bestPos = 0
      let bestDist = Number.POSITIVE_INFINITY

      for (let pos = 0; pos < remainingIndices.length; pos += 1) {
        const candIdx = remainingIndices[pos]
        const dist = getDistanceKm(
          currentKey,
          currentLoc,
          `cand-${candIdx}`,
          candidateLocs[candIdx],
        )
        if (dist < bestDist) {
          bestDist = dist
          bestPos = pos
        }
      }

      const [chosenIdx] = remainingIndices.splice(bestPos, 1)
      sortedCandidates.push(candidates[chosenIdx])
      currentKey = `cand-${chosenIdx}`
      currentLoc = candidateLocs[chosenIdx]
    }

    const assembled = [
      ...completedStops,
      ...sortedCandidates,
      ...(anchoredTail ? [anchoredTail] : []),
    ]
    return rechainAndRecalculateStops(assembled, locations, {
      baseOrigin,
      preserveCompleted,
    })
  }

  const assembled = [
    ...completedStops,
    ...candidates,
    ...(anchoredTail ? [anchoredTail] : []),
  ]
  return rechainAndRecalculateStops(assembled, locations, {
    baseOrigin,
    preserveCompleted,
  })
}
