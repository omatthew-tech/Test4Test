import type { CSSProperties, MouseEventHandler, ReactNode } from "react";
import { useState } from "react";
import {
  ChartNoAxesCombined,
  Coins,
  HandCoins,
  FolderOpen,
  ListChecks,
  MessageCircle,
  LogOut,
  Newspaper,
  Plus,
  Share2,
  UserRound,
} from "lucide-react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  ApplicationShell as DesignSystemApplicationShell,
  Cluster,
  Container,
  IconButton,
  Menu,
  PageHeader,
  Stack,
  Surface as DesignSystemSurface,
  Test4TestBrand,
  Toast,
  TopNavigation,
} from "@test4test/design-system";
import { useAccountState, useAppActions } from "../context/AppStateContext";
import { useRouteTitle } from "../lib/routeTitle";
import { useChatUnreadCount } from "../context/ChatContext";
import styles from "./Layout.module.css";

const supportEmail = "support@test4test.io";

function SiteFooter() {
  return (
    <footer className={styles.footer}>
      <Container>
        <div className={styles.footerGrid}>
          <Stack gap="sm">
            <Test4TestBrand />
            <p className={styles.copyright}>
              &copy; {new Date().getFullYear()} Test4Test. All rights reserved.
            </p>
          </Stack>
          <nav aria-label="Product">
            <h2 className={styles.footerHeading}>Product</h2>
            <ul className={styles.footerList}>
              <li>
                <NavLink to="/submit">Get your app tested</NavLink>
              </li>
              <li>
                <NavLink to="/get-paid-to-test">Get paid to test</NavLink>
              </li>
              <li>
                <NavLink to="/blog">Blog</NavLink>
              </li>
              <li>
                <NavLink to="/sign-in">Sign in</NavLink>
              </li>
            </ul>
          </nav>
          <div>
            <h2 className={styles.footerHeading}>Support</h2>
            <a href={`mailto:${supportEmail}`}>{supportEmail}</a>
          </div>
        </div>
      </Container>
    </footer>
  );
}

export function AppShell({
  title,
  description,
  actions,
  eyebrowLabel,
  variant = "default",
  hideMemberChrome = false,
  hideSiteHeader = false,
  contentWidth = "container",
  headerAlignment = "start",
  children,
}: {
  title?: string;
  description?: string;
  actions?: ReactNode;
  eyebrowLabel?: string | null;
  variant?: "default" | "marketing";
  hideMemberChrome?: boolean;
  hideSiteHeader?: boolean;
  contentWidth?: "container" | "viewport" | "data";
  headerAlignment?: "start" | "center";
  children: ReactNode;
}) {
  const location = useLocation();
  useRouteTitle(location.pathname);
  const navigate = useNavigate();
  const { currentUser } = useAccountState();
  const unreadCount = useChatUnreadCount();
  const { signOut } = useAppActions();
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const showSignInOnly = location.pathname === "/" || location.pathname === "/get-paid-to-test";
  const showMemberNav = Boolean(currentUser) && !hideMemberChrome;

  const memberItems =
    currentUser?.accountType === "tester"
      ? [{ to: "/earn", label: "Earn", icon: <Coins /> }]
      : [
          { to: "/earn", label: "Earn", icon: <Coins /> },
          ...(currentUser?.isGuest
            ? [{ to: "/my-tests", label: "My tests", icon: <FolderOpen /> }]
            : []),
          { to: "/share", label: "Share", icon: <Share2 /> },
          { to: "/analytics", label: "Feedback", icon: <ChartNoAxesCombined /> },
        ];
  const guestItems = [
    { to: "/blog", label: "Blog", icon: <Newspaper /> },
    { to: "/get-paid-to-test", label: "Get paid to test", icon: <HandCoins /> },
  ];
  const handleSelectedTesterLandingClick: MouseEventHandler<HTMLDivElement> = (event) => {
    if (location.pathname !== "/get-paid-to-test" || !(event.target instanceof Element)) return;

    const testerLandingLink = event.target.closest('a[href="/get-paid-to-test"]');
    if (!testerLandingLink) return;

    event.preventDefault();
    navigate("/");
  };

  const handleSignOut = async () => {
    if (isSigningOut) return;
    const isTester = currentUser?.accountType === "tester";
    setIsSigningOut(true);
    setSignOutError("");
    try {
      await signOut();
      navigate(isTester ? "/get-paid-to-test" : "/", { replace: isTester });
    } catch {
      setSignOutError("We couldn't sign you out. Please try again.");
    } finally {
      setIsSigningOut(false);
    }
  };

  const accountHref = (to: string) => {
    const fixtureSearch = new URLSearchParams();
    // Keep fixture identity across local preview routes; production URLs stay unchanged.
    if (import.meta.env.DEV && import.meta.env.VITE_DS_FIXTURES === "1") {
      const currentSearch = new URLSearchParams(location.search);
      for (const name of ["ds-user", "ds-tester"]) {
        const value = currentSearch.get(name);
        if (value) fixtureSearch.set(name, value);
      }
    }
    const search = fixtureSearch.toString();
    return search ? `${to}?${search}` : to;
  };
  const accountDestinations = [
    ...(currentUser?.isGuest
      ? [{ id: "claim", label: "Claim with email", to: "/claim", icon: <UserRound /> }]
      : [{ id: "profile", label: "Profile", to: accountHref("/profile"), icon: <UserRound /> }]),
    {
      id: "messages",
      label: unreadCount ? `Messages (${unreadCount})` : "Messages",
      to: accountHref("/messages"),
      icon: <MessageCircle />,
      separatorBefore: currentUser?.accountType !== "tester",
    },
    ...(currentUser?.accountType === "tester"
      ? []
      : [
          {
            id: "my-reviews",
            label: "My reviews",
            to: accountHref("/submissions"),
            icon: <ListChecks />,
          },
          {
            id: "new-app",
            label: "New app",
            to: accountHref("/submit"),
            icon: <Plus />,
          },
          {
            id: "buy-credits",
            label: "Buy credits",
            to: accountHref("/buy-credits"),
            icon: <Coins />,
          },
        ]),
  ];
  const signOutItem = {
    id: "sign-out",
    label: isSigningOut ? "Signing out..." : "Sign out",
    icon: <LogOut />,
    separatorBefore: true,
    disabled: isSigningOut,
    onSelect: () => {
      void handleSignOut();
    },
  };

  const accountActions = currentUser?.isGuest ? [] : [signOutItem];
  const renderProfileMenu = () => (
    <Menu
      key={`${location.key}-${currentUser?.id}`}
      label="Profile menu"
      align="end"
      trigger={
        <IconButton className={styles.profileTrigger} label="Profile menu">
          <UserRound aria-hidden="true" size={24} />
        </IconButton>
      }
      items={[
        ...accountDestinations.map(({ to, ...item }) => ({
          ...item,
          onSelect: () => navigate(to),
        })),
        ...accountActions,
      ]}
    />
  );

  const signInLink = (
    <NavLink to="/sign-in" className={styles.profileLink}>
      Sign in
    </NavLink>
  );
  const navigationActions = hideMemberChrome ? null : currentUser ? (
    renderProfileMenu()
  ) : showSignInOnly ? (
    signInLink
  ) : (
    <Cluster gap="sm">
      {signInLink}
      <NavLink className={styles.startLink} to="/submit">
        Get started
      </NavLink>
    </Cluster>
  );

  const content = (
    <Stack gap="xl">
      {title || description || actions ? (
        <PageHeader
          title={title}
          description={description}
          actions={actions}
          alignment={headerAlignment}
          eyebrow={
            title && eyebrowLabel ? (
              <span className={styles.eyebrow}>{eyebrowLabel}</span>
            ) : undefined
          }
        />
      ) : null}
      {children}
      <Toast open={Boolean(signOutError)} tone="danger">
        {signOutError}
      </Toast>
    </Stack>
  );

  return (
    <DesignSystemApplicationShell
      className={`${styles.shell} ${variant === "marketing" ? styles.marketing : ""}`.trim()}
      data-route={location.pathname}
      header={
        !hideSiteHeader ? (
          <div onClickCapture={handleSelectedTesterLandingClick}>
            <TopNavigation
              items={showMemberNav ? memberItems : guestItems}
              actions={navigationActions}
              mobileAccountItems={
                showMemberNav ? [...accountDestinations, ...accountActions] : undefined
              }
            />
          </div>
        ) : undefined
      }
      mainClassName={styles.main}
      footer={variant === "marketing" ? <SiteFooter /> : undefined}
    >
      {contentWidth === "viewport" ? (
        content
      ) : (
        <Container size={contentWidth === "data" ? "data" : "full"}>{content}</Container>
      )}
    </DesignSystemApplicationShell>
  );
}

export function Surface({
  className = "",
  style,
  children,
}: {
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  // ds-exception: runtime-measurements — forwards the Earn-row placement geometry only.
  return (
    <DesignSystemSurface as="section" className={className} style={style}>
      {children}
    </DesignSystemSurface>
  );
}
