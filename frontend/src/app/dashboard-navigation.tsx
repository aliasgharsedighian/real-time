import { useCallback, useEffect, useLayoutEffect, useRef, type ComponentProps } from "react";
import { Link, matchPath, useBlocker, useLocation, useNavigate } from "react-router-dom";

export const dashboardHome = "/dashboard";
export const dashboardProfile = "/dashboard/profile";
export const completeProfilePath = `${dashboardProfile}/complete-profile`;
export const legacyCompleteProfilePath = "/dashboard/complete-profile";
const isDashboardHome = (pathname: string) => !!matchPath(dashboardHome, pathname);

function dashboardNavigation(pathname: string, currentState: unknown, to: string, state?: object) {
  const history = currentState as { dashboardFromInbox?: boolean; dashboardFromProfile?: boolean } | null;
  const toInbox = isDashboardHome(to);
  const toProfile = !!matchPath(dashboardProfile, to);
  const fromProfile = !!matchPath(dashboardProfile, pathname);
  const fromProfileEditor = !!matchPath(completeProfilePath, pathname);
  // Keep the inbox entry behind a single slot for the active dashboard page.
  const pushFromInbox = isDashboardHome(pathname) && !toInbox;
  const pushFromProfile = fromProfile && !!matchPath(completeProfilePath, to);
  return {
    goBack: (toInbox && history?.dashboardFromInbox === true && !history.dashboardFromProfile) ||
      (toProfile && fromProfileEditor && history?.dashboardFromProfile === true),
    replace: !pushFromInbox && !pushFromProfile,
    state: toInbox ? state : {
      ...state,
      dashboardFromInbox: pushFromInbox || history?.dashboardFromInbox === true,
      dashboardFromProfile: pushFromProfile,
    },
  };
}

export function useDashboardNavigate() {
  const navigate = useNavigate();
  const { pathname, state: currentState } = useLocation();
  const current = useRef({ pathname, currentState, navigate });
  // Notifications and other deferred actions can outlive the route that created them.
  useLayoutEffect(() => {
    current.current = { pathname, currentState, navigate };
  }, [currentState, navigate, pathname]);
  return useCallback((to: string, options?: { state?: object }) => {
    const { pathname, currentState, navigate } = current.current;
    const { goBack, ...navigation } = dashboardNavigation(pathname, currentState, to, options?.state);
    return goBack ? navigate(-1) : navigate(to, navigation);
  }, []);
}

type DashboardLinkProps = Omit<ComponentProps<typeof Link>, "to" | "state" | "replace"> & {
  to: string;
  state?: object;
};

export function DashboardLink({ to, state, onClick, ...props }: DashboardLinkProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { goBack, ...navigation } = dashboardNavigation(location.pathname, location.state, to, state);
  return (
    <Link
      {...props}
      {...navigation}
      to={to}
      onClick={(event) => {
        onClick?.(event);
        if (
          goBack && !event.defaultPrevented && event.button === 0 &&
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
