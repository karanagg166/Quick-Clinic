import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { getAuthenticatedUserFromToken } from '@/lib/auth-token';
import { decideRouteAccess } from '@/lib/route-access';

export async function proxy(request: NextRequest) {
    const { pathname, search } = request.nextUrl;
    const user = request.cookies.get('token')?.value
        ? await getAuthenticatedUserFromToken(request)
        : null;

    const decision = decideRouteAccess(pathname, search, user?.role);
    if (decision.action === 'login') {
        const login = new URL('/auth/login', request.url);
        login.searchParams.set('next', decision.next);
        return NextResponse.redirect(login);
    }
    if (decision.action === 'forbidden') {
        return NextResponse.redirect(new URL('/unauthorized', request.url));
    }
    return NextResponse.next();
}

export const config = {
    matcher: [
        '/admin/:path*',
        '/doctor/:path*',
        '/patient/:path*',
        '/user/:path*',
    ],
};
