'use client';

import React, { useEffect, useTransition } from 'react';
import NextLink, { type LinkProps as NextLinkProps } from 'next/link';
import { useRouter, usePathname, useSearchParams as useNextSearchParams, useParams as useNextParams } from 'next/navigation';

export interface LocationState {
  pathname: string;
  search: string;
  hash: string;
  key?: string;
}

export function useLocation(): LocationState {
  const pathname = usePathname() || '/';
  const searchParams = useNextSearchParams();
  const search = searchParams?.toString() ? `?${searchParams.toString()}` : '';

  return {
    pathname,
    search,
    hash: typeof window !== 'undefined' ? window.location.hash : '',
    key: 'next',
  };
}

export function useNavigate() {
  const router = useRouter();
  const [, startTransition] = useTransition();

  return (to: string | number, options?: { replace?: boolean; state?: any }) => {
    if (typeof to === 'number') {
      if (to === -1) {
        if (typeof window !== 'undefined') window.history.back();
        else router.back();
      }
      return;
    }
    startTransition(() => {
      if (options?.replace) {
        router.replace(to);
      } else {
        router.push(to);
      }
    });
  };
}

export type SetURLSearchParams = (
  next: URLSearchParams | Record<string, string> | ((prev: URLSearchParams) => URLSearchParams | Record<string, string>),
  options?: { replace?: boolean }
) => void;

export function useSearchParams(): [URLSearchParams, SetURLSearchParams] {
  const router = useRouter();
  const pathname = usePathname();
  let searchParams: URLSearchParams | null = null;
  try {
    searchParams = useNextSearchParams();
  } catch {
    // Graceful fallback during build-time rendering
  }

  const current = new URLSearchParams(
    searchParams?.toString() ?? (typeof window !== 'undefined' ? window.location.search : '')
  );

  const setSearchParams: SetURLSearchParams = (next, options) => {
    let resolved = typeof next === 'function' ? next(new URLSearchParams(current)) : next;
    const qs = resolved instanceof URLSearchParams ? resolved.toString() : new URLSearchParams(resolved).toString();
    const url = `${pathname}${qs ? `?${qs}` : ''}`;
    if (options?.replace === false) {
      router.push(url);
    } else {
      router.replace(url);
    }
  };

  return [current, setSearchParams];
}

export function useParams<T extends Record<string, string | string[]> = Record<string, string>>(): T {
  const params = useNextParams();
  return (params ?? {}) as T;
}

export interface NavLinkProps extends Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, 'className' | 'children'> {
  to: string;
  end?: boolean;
  className?: string | ((props: { isActive: boolean }) => string);
  children?: React.ReactNode | ((props: { isActive: boolean }) => React.ReactNode);
  title?: string;
  replace?: boolean;
}

export function NavLink({ to, end, className, children, replace, ...rest }: NavLinkProps) {
  const pathname = usePathname() || '/';
  const isActive = end ? pathname === to : pathname === to || pathname.startsWith(`${to}/`);

  const computedClassName = typeof className === 'function' ? className({ isActive }) : className;
  const computedChildren = typeof children === 'function' ? children({ isActive }) : children;

  return (
    <NextLink href={to} replace={replace} className={computedClassName} {...rest}>
      {computedChildren}
    </NextLink>
  );
}

export interface LinkProps extends Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  to?: string;
  href?: string;
  replace?: boolean;
}

export function Link({ to, href, replace, children, ...rest }: LinkProps) {
  const target = to || href || '#';
  return (
    <NextLink href={target} replace={replace} {...rest}>
      {children}
    </NextLink>
  );
}

export function Navigate({ to, replace = true }: { to: string; replace?: boolean; state?: any }) {
  const router = useRouter();
  useEffect(() => {
    if (replace) {
      router.replace(to);
    } else {
      router.push(to);
    }
  }, [router, to, replace]);

  return null;
}

export function Outlet() {
  return null;
}
