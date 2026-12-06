import { useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";

import { useSite } from "../context/SiteContext";

const NewsTicker = ({ items }) => {
  if (!items.length) return null;
  const loop = [...items, ...items];
  return (
    <div className="news-ticker">
      <div className="news-track">
        {loop.map((item, index) => (
          <Link key={`${item.id}-${index}`} to={`/announcements/${item.id}`}>
            <strong>News</strong>
            {item.title}
          </Link>
        ))}
      </div>
    </div>
  );
};

const PRIMARY_PATHS = ["/", "/about", "/programs", "/admissions", "/teachers", "/students", "/activities", "/gallery", "/contact"];

const ActivityMenu = ({ item, places, onNavigate }) => {
  const { pathname, search } = useLocation();
  const current = new URLSearchParams(search).get("place") || "";
  const onPage = pathname === "/activities";
  return (
    <div className="site-more site-activities">
      <NavLink to="/activities" onClick={onNavigate}>
        {item.label}
      </NavLink>
      {places.length ? (
        <div className="site-more-menu">
          <Link className={`chip${onPage && !current ? " is-on" : ""}`} to="/activities" onClick={onNavigate}>
            All
          </Link>
          {places.map((place) => (
            <Link
              key={place.key}
              className={`chip${onPage && current === place.key ? " is-on" : ""}`}
              to={`/activities?place=${encodeURIComponent(place.key)}`}
              onClick={onNavigate}
            >
              {place.label}
            </Link>
          ))}
        </div>
      ) : null}
    </div>
  );
};

const SiteLayout = () => {
  const { site, loading } = useSite();
  const [open, setOpen] = useState(false);
  const nav = site.nav || [];
  const primary = nav.filter((item) => PRIMARY_PATHS.includes(item.path));
  const more = nav.filter((item) => !PRIMARY_PATHS.includes(item.path));
  const news = site.page_flags?.announcements === false ? [] : (site.announcements || []).slice(0, 8);
  const flags = site.page_flags || {};
  const activityPlaces = (site.activity_places || []).filter((place) => flags[place.key] !== false);
  const closeNav = () => setOpen(false);

  return (
    <div className="site-shell">
      <div className="site-topbar">
        <div className="site-wrap site-topbar-inner">
          <span>{[site.phone, site.email, site.address].filter(Boolean).join("  ·  ")}</span>
          <span className="site-top-socials">
            {site.facebook ? <a href={site.facebook}>Facebook</a> : null}
            {site.twitter ? <a href={site.twitter}>X</a> : null}
            {site.instagram ? <a href={site.instagram}>Instagram</a> : null}
            {site.youtube ? <a href={site.youtube}>YouTube</a> : null}
          </span>
        </div>
      </div>
      <header className="site-header">
        <div className="site-wrap site-header-inner">
          <Link to="/" className="site-brand" onClick={closeNav}>
            {site.logo_url ? <img src={site.logo_url} alt={site.site_name} /> : <span className="brand-mark">{(site.site_name || "U").slice(0, 1)}</span>}
            <span>
              <strong>{site.site_name}</strong>
              {site.tagline ? <em>{site.tagline}</em> : null}
            </span>
          </Link>
          <button className="site-menu-btn" type="button" onClick={() => setOpen((v) => !v)} aria-label="Menu" aria-expanded={open}>
            <span aria-hidden="true" />
          </button>
        </div>
        <div className={`site-nav-strip ${open ? "is-open" : ""}`}>
          <nav className="site-wrap site-nav">
            {primary.map((item) => (
              item.path === "/activities" ? (
                <ActivityMenu key={item.path} item={item} places={activityPlaces} onNavigate={closeNav} />
              ) : (
                <NavLink key={item.path} to={item.path} end={item.path === "/"} onClick={closeNav}>
                  {item.label}
                </NavLink>
              )
            ))}
            {more.length ? (
              <div className="site-more">
                <span>More</span>
                <div className="site-more-menu">
                  {more.map((item) => (
                    <NavLink key={item.path} to={item.path} onClick={closeNav}>
                      {item.label}
                    </NavLink>
                  ))}
                </div>
              </div>
            ) : null}
            {site.show_login_button ? (
              <a className="site-login" href={site.login_path || "/login"}>
                {site.login_label || "Login"}
              </a>
            ) : null}
          </nav>
        </div>
      </header>
      {loading ? null : <NewsTicker items={news} />}
      <main className="site-main">{loading ? <div className="site-wrap site-loading">Loading…</div> : <Outlet />}</main>
      <footer className="site-footer">
        <div className="site-wrap site-footer-grid">
          <div className="site-footer-brand">
            <strong>{site.site_name}</strong>
            <p>{site.footer_text}</p>
          </div>
          <div>
            <strong>Visit</strong>
            {site.address ? <p>{site.address}</p> : null}
            {site.phone ? <p>{site.phone}</p> : null}
            {site.email ? <p>{site.email}</p> : null}
          </div>
          <div>
            <strong>Explore</strong>
            <div className="site-socials">
              {nav.map((item) => (
                <Link key={item.path} to={item.path}>
                  {item.label}
                </Link>
              ))}
            </div>
          </div>
        </div>
        <div className="site-footer-bar">
          <div className="site-wrap">{site.site_name}</div>
        </div>
      </footer>
    </div>
  );
};

export default SiteLayout;
