import { useCallback, useEffect, useLayoutEffect, useRef, type ComponentProps } from "react";
import { Link, matchPath, useBlocker, useLocation, useNavigate } from "react-router-dom";

export const dashboardHome = "/dashboard";
const isDashboardHome = (pathname: string) => !!matchPath(dashboardHome, pathname);
const hasInboxBehind = (state: unknown) =>
  !!state && typeof state === "object" && "dashboardFromInbox" in state && state.dashboardFromInbox === true;

function dashboardNavigation(pathname: string, fromInbox: boolean, to: string, state?: object) {
  const toInbox = isDashboardHome(to);
  // Keep the inbox entry behind a single slot for the active dashboard page.
  const push = isDashboardHome(pathname) && !toInbox;
  return {
    backToInbox: toInbox && fromInbox,
    replace: !push,
    state: toInbox ? state : { ...state, dashboardFromInbox: push || fromInbox },
  };
}

export function useDashboardNavigate() {
  const navigate = useNavigate();
  const { pathname, state: currentState } = useLocation();
  const fromInbox = hasInboxBehind(currentState);
  const current = useRef({ pathname, fromInbox, navigate });
  // Notifications and other deferred actions can outlive the route that created them.
  useLayoutEffect(() => {
    current.current = { pathname, fromInbox, navigate };
  }, [fromInbox, navigate, pathname]);
  return useCallback((to: string, options?: { state?: object }) => {
    const { pathname, fromInbox, navigate } = current.current;
    const { backToInbox, ...navigation } = dashboardNavigation(pathname, fromInbox, to, options?.state);
    return backToInbox ? navigate(-1) : navigate(to, navigation);
  }, []);
}

type DashboardLinkProps = Omit<ComponentProps<typeof Link>, "to" | "state" | "replace"> & {
  to: string;
  state?: object;
};

export function DashboardLink({ to, state, onClick, ...props }: DashboardLinkProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { backToInbox, ...navigation } = dashboardNavigation(location.pathname, hasInboxBehind(location.state), to, state);
  return (
    <Link
      {...props}
      {...navigation}
      to={to}
      onClick={(event) => {
        onClick?.(event);
        if (
          backToInbox && !event.defaultPrevented && event.button === 0 &&
          (!props.target || props.target === "_self") && !props.reloadDocument &&
          !event.metaKey && !event.altKey && !event.ctrlKey && !event.shiftKey
        ) {
          event.preventDefault();
          void navigate(-1);
        }
      }}
    />
  );
}

export function useDashboardHistory() {
  const blocker = useBlocker(({ historyAction, currentLocation, nextLocation }) =>
    historyAction === "POP" && isDashboardHome(currentLocation.pathname) &&
    !isDashboardHome(nextLocation.pathname),
  );
  useEffect(() => {
    if (blocker.state === "blocked") blocker.reset();
  }, [blocker]);
}
