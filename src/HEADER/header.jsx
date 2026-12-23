import LOGO from "../image/LOGO.png";
import wayofgroups from "../image/Library.png";
import quiz from "../image/training rock.png";
import Home from "../image/Home button.png";
import Short from "../image/short-icon.png";
import "./MobileNavigation.scss";

import {
  NavLink,
  Link,
  useNavigate,
  useLocation
} from "react-router-dom";

import {
  getCurrentUser,
  getSignInErrorMessage,
  loginWithGoogle,
  logoutUser,
  subscribeToAuth
} from "../services/auth";

import {
  the_animation_obj
} from "./ANIMATION";

import {
  default as React,
  useEffect,
  useRef,
  useState
} from "react";

const compactQuery = "(max-width: 999px)";
const mobileDestinations = [
  { to: "/", label: "Home", icon: Home },
  { to: "/library", label: "Library", icon: wayofgroups },
  { to: "/training", label: "Training", icon: quiz },
  { to: "/shorts", label: "Shorts", icon: Short },
  { to: "/training/profile", label: "Profile", icon: LOGO }
];

function NAV() {
  const old_Y_value = useRef(window.scrollY);
  const accountRef = useRef(null);
  const mobileMenuRef = useRef(null);
  const mobileToggleRef = useRef(null);
  const [user, setUser] = useState(getCurrentUser);
  const [accountOpen, setAccountOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [compact, setCompact] = useState(() => window.matchMedia?.(compactQuery).matches ?? window.innerWidth < 1000);
  const navigate = useNavigate();
  const { pathname } = useLocation();

  const mobileActive = (to) => to === "/"
    ? pathname === "/"
    : to === "/training"
      ? pathname.startsWith("/training") && pathname !== "/training/profile"
      : pathname === to;

  useEffect(() => {
    const media = window.matchMedia?.(compactQuery);
    const update = () => setCompact(media?.matches ?? window.innerWidth < 1000);
    media?.addEventListener?.("change", update);
    if (!media) window.addEventListener("resize", update);
    return () => { media?.removeEventListener?.("change", update); window.removeEventListener("resize", update); };
  }, []);

  useEffect(() => { setMobileMenuOpen(false); }, [pathname, compact]);

  useEffect(() => {
    if (!mobileMenuOpen) return undefined;
    mobileMenuRef.current?.querySelector("a, button")?.focus();
    function onKeyDown(event) {
      if (event.key === "Escape") {
        setMobileMenuOpen(false);
        mobileToggleRef.current?.focus();
      }
    }
    function onPointerDown(event) {
      if (!mobileMenuRef.current?.contains(event.target) && !mobileToggleRef.current?.contains(event.target)) {
        setMobileMenuOpen(false);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => { document.removeEventListener("keydown", onKeyDown); document.removeEventListener("pointerdown", onPointerDown); };
  }, [mobileMenuOpen]);

  useEffect(() => {
    const nav = document.getElementById("NAV");

    if (!nav) return;

    const navHeight = nav.offsetHeight;

 

    function nav_contract() {
      const currentY = window.scrollY;

      if (compact || mobileMenuOpen) {
        old_Y_value.current = currentY;
        return;
      } else if (currentY > old_Y_value.current && currentY > 70) {
        the_animation_obj.the_nav_anime(
          nav,
          navHeight * -1.6
        );
      } else {
        the_animation_obj.the_nav_anime(
          nav,
          0
        );
      }

      old_Y_value.current = currentY;
    }

    window.addEventListener(
      "scroll",
      nav_contract,
      { passive: true }
    );
    window.addEventListener("resize", nav_contract);
    if (compact) the_animation_obj.the_nav_anime(nav, 0);

    return () => {
      window.removeEventListener(
        "scroll",
        nav_contract
      );
      window.removeEventListener("resize", nav_contract);
    };
  }, [compact, mobileMenuOpen]);

  useEffect(() => subscribeToAuth((currentUser) => {
    setUser(currentUser);

    if (!currentUser) {
      setAccountOpen(false);
      setMobileMenuOpen(false);
    }
  }), []);

  useEffect(() => {
    if (!accountOpen) return undefined;

    function closeAccountMenu(event) {
      if (!accountRef.current?.contains(event.target)) {
        setAccountOpen(false);
      }
    }

    function closeAccountMenuWithEscape(event) {
      if (event.key === "Escape") {
        setAccountOpen(false);
      }
    }

    document.addEventListener("mousedown", closeAccountMenu);
    document.addEventListener("keydown", closeAccountMenuWithEscape);

    return () => {
      document.removeEventListener("mousedown", closeAccountMenu);
      document.removeEventListener("keydown", closeAccountMenuWithEscape);
    };
  }, [accountOpen]);

  const handleLogin = async () => {
    setLoginError("");
    try {
      await loginWithGoogle();
    } catch (error) {
      setLoginError(getSignInErrorMessage(error));
      console.error(
        "Login failed:",
        error
      );
    }
  };

  const handleLogout = async () => {
    try {
      await logoutUser();
      setAccountOpen(false);
      setMobileMenuOpen(false);
    } catch (error) {
      console.error(
        "Sign out failed:",
        error
      );
    }
  };

  const userLabel = user?.displayName || user?.email || "Account";
  const fallbackInitial = userLabel.trim().charAt(0).toUpperCase() || "U";

  return (
    <header className="site-header">
      <nav id="NAV">
        <Link
          to="/"
          className="nav-logo"
        >
          <img
            src={LOGO}
            alt="Edulience"
          />

          <h3>
            EDULIENCE
          </h3>
        </Link>

        {compact && <button
          type="button"
          ref={mobileToggleRef}
          className="nav-mobile-toggle"
          aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
          aria-expanded={mobileMenuOpen}
          aria-controls="nav-mobile-menu"
          onClick={() => setMobileMenuOpen(open => !open)}
        ><span aria-hidden="true" className="nav-mobile-toggle__bars"><i/><i/><i/></span></button>}

        <div className="nav-links">
          <NavLink
            to="/"
            className={({ isActive }) =>
              isActive
                ? "nav-item active"
                : "nav-item"
            }
          >
            <img
              src={Home}
              alt=""
            />

            <span>
              Home
            </span>
          </NavLink>

          <NavLink
            to="/library"
            className={({ isActive }) =>
              isActive
                ? "nav-item active"
                : "nav-item"
            }
          >
            <img
              src={wayofgroups}
              alt=""
            />
            <span>Library</span>
          </NavLink>

          <NavLink
            to="/training"
            className={({ isActive }) =>
              isActive
                ? "nav-item active"
                : "nav-item"
            }
          >
            <img
              src={quiz}
              alt=""
            />

            <span>
              Training
            </span>
          </NavLink>

          <NavLink
            to="/shorts"
            className={({ isActive }) =>
              isActive
                ? "nav-item active"
                : "nav-item"
            }
          >
            <img src={Short}/>
            <span>Shorts</span>
          </NavLink>
        </div>

       {user ? (
      <div
        className="nav-account"
        ref={accountRef}
      >
        {/* Avatar -> Learning Profile */}

        {/* Name -> Account menu */}
        <button
          type="button"
          className="nav-account-button"
          aria-expanded={accountOpen}
          aria-haspopup="menu"
          aria-label={`Open account menu for ${userLabel}`}
          onClick={() => {
            setAccountOpen((isOpen) => !isOpen);
          }}
        >
          {user.photoURL ? (
            <img
              className="nav-avatar"
              src={user.photoURL}
              alt=""
            />
          ) : (
            <span
              className="nav-avatar nav-avatar-fallback"
              aria-hidden="true"
            >
              {fallbackInitial}
            </span>
          )}
          <span className="nav-account-name">
            {user.displayName || user.email}
          </span>
        </button>

        {accountOpen && (
          <div
            className="nav-account-menu"
            role="menu"
          >
            <div className="nav-account-details">
              {user.displayName && (
                <strong>
                  {user.displayName}
                </strong>
              )}

              {user.email && (
                <span>
                  {user.email}
                </span>
              )}
            </div>

            <button
              type="button"
              role="menuitem"
              className="nav-sign-in"
              onClick={() => {
                navigate("/training/profile");
                setAccountOpen(false);
              }}
            >
              Learning profile
            </button>

            <button
              type="button"
              className="nav-sign-out"
              role="menuitem"
              onClick={handleLogout}
            >
              Sign out
            </button>
          </div>
        )}
      </div>
    ) : (
      <button
        type="button"
        className="nav-sign-in"
        onClick={handleLogin}
      >
        Sign in
      </button>
    )}
        {compact && <div id="nav-mobile-menu" ref={mobileMenuRef} className="nav-mobile-menu" role="navigation" aria-label="Site menu" hidden={!mobileMenuOpen}>
          <div className="nav-mobile-menu__links">
            {mobileDestinations.map(({ to, label, icon }) => <Link key={to} to={to} className={mobileActive(to) ? "nav-mobile-menu__link active" : "nav-mobile-menu__link"} aria-current={mobileActive(to) ? "page" : undefined} onClick={() => setMobileMenuOpen(false)}><img src={icon} alt="" /><span>{label}</span></Link>)}
          </div>
          <div className="nav-mobile-menu__account">
            {user ? <><div className="nav-mobile-menu__identity"><strong>{user.displayName || "Account"}</strong>{user.email && <span>{user.email}</span>}</div><button type="button" onClick={() => { navigate("/training/profile"); setMobileMenuOpen(false); }}>Learning Profile</button><button type="button" onClick={handleLogout}>Sign out</button></>
              : <button type="button" onClick={() => { setMobileMenuOpen(false); void handleLogin(); }}>Sign in</button>}
          </div>
        </div>}
      </nav>
      {loginError && !user && <div className="nav-auth-error" role="alert">{loginError}<button type="button" aria-label="Dismiss sign-in error" onClick={() => setLoginError("")}>×</button></div>}
      {compact && <nav className="nav-mobile-bottom" aria-label="Bottom navigation">
        {mobileDestinations.map(({ to, label, icon }) => <Link key={to} to={to} className={mobileActive(to) ? "nav-mobile-bottom__item active" : "nav-mobile-bottom__item"} aria-current={mobileActive(to) ? "page" : undefined} onClick={() => setMobileMenuOpen(false)}><img src={icon} alt="" /><span>{label}</span></Link>)}
      </nav>}
    </header>
  );
}

export default NAV;
