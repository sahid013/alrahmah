import { NextResponse, type NextRequest } from 'next/server';
import { isUkPostcode, normalisePostcode } from '@/lib/giving/types';

/**
 * GET /api/giving/postcode?postcode=LS7 3JB → `{ town }` (200), or 404 when the postcode doesn't
 * exist. For the Gift Aid address on the donation form (`PostcodeCheck`): shows the donor the
 * town so they can see the postcode is right, and saves it with the address. Looked up here,
 * not in the browser, in the free open-data postcodes.io (ONS Postcode Directory), so the
 * donor's browser and IP address go nowhere else. Only the postcode is sent. Any other failure
 * answers 502 and the form carries on without the check.
 */
export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get('postcode') ?? '';
  if (!isUkPostcode(raw)) return NextResponse.json({ error: 'Not a UK postcode' }, { status: 400 });
  const postcode = normalisePostcode(raw);
  try {
    const res = await fetch(`https://api.postcodes.io/postcodes/${encodeURIComponent(postcode)}`, {
      signal: AbortSignal.timeout(4000),
      next: { revalidate: 60 * 60 * 24 * 30 },
    });
    if (res.status === 404) return NextResponse.json({ found: false }, { status: 404 });
    if (!res.ok) throw new Error(`postcodes.io ${res.status}`);
    const data = (await res.json()) as {
      result?: { admin_district?: string | null; parish?: string | null };
    };
    const town = data.result?.admin_district ?? data.result?.parish ?? undefined;
    return NextResponse.json(
      { town },
      { headers: { 'Cache-Control': 'public, max-age=86400, s-maxage=2592000' } },
    );
  } catch (error) {
    console.error(
      '[giving] postcode lookup failed',
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json({ error: 'Lookup unavailable' }, { status: 502 });
  }
}
