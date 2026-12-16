import React, { useState } from "react";
import { Link } from "react-router-dom";
import { MaterialIcons } from "@/web/icons";
import { routeUrl, type Href } from "@/web/navigation";
import type { DashboardSection } from "./RoleDashboard";
import "./AdvisorOverview.css";

type Props = {
  title: string;
  subtitle: string;
  code?: string;
  districts?: string[];
  tools: DashboardSection[];
  stats: { key: string; icon: DashboardSection["icon"]; label: string; value: string; route: Href }[];
};

export default function AdvisorOverview({ title, subtitle, code, districts, tools, stats }: Props) {
  const [copy, setCopy] = useState("");
  async function copyCode() {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopy("Copied");
    } catch {
      setCopy("Select the ID to copy it manually.");
    }
  }
  return <div className="advisor-overview">
    <header>
      <div className="ao-wrap ao-head">
        <div>
          <h1>{title}</h1>
          <p>{subtitle}</p>
          <div className="ao-links">
            <Link to="/post"><MaterialIcons name="add" size={19}/>Post property</Link>
            <Link to="/home">Explore spaces <MaterialIcons name="north-east" size={16}/></Link>
          </div>
        </div>
        <section className="ao-id" aria-label="Advisor ID">
          <div className="ao-line"><MaterialIcons name="badge" size={20}/>Advisor ID</div>
          <div className="ao-code">
            <strong>{code || "Unavailable"}</strong>
            {code && <button type="button" onClick={copyCode} aria-live="polite">
              <MaterialIcons name={copy==="Copied"?"check":"content-copy"} size={16}/>
              {copy==="Copied"?"Copied":"Copy ID"}
            </button>}
          </div>
          <div className="ao-line"><MaterialIcons name="location-on" size={17}/>{districts?.length ? districts.join(", ") : "All districts"}</div>
          {code && <p role="status">{copy && copy!=="Copied" ? copy : "Share this ID with sellers to receive their submissions directly."}</p>}
        </section>
      </div>
    </header>
    <div className="ao-wrap">
      <nav className="ao-stats" aria-label="Account overview">
        {stats.map(item=><Link key={item.key} to={routeUrl(item.route)}>
          <span className="ao-icon"><MaterialIcons name={item.icon || "badge"} size={22}/></span>
          <div><strong>{item.value}</strong>{item.label}</div>
        </Link>)}
      </nav>
      <h2>Workspace tools</h2>
      <div className="ao-tools">
        {tools.map(tool=>tool.route && <Link key={tool.title} to={routeUrl(tool.route)}>
          <span className="ao-icon"><MaterialIcons name={tool.icon || "badge"} size={23}/></span>
          <div><h3>{tool.title}</h3><p>{tool.description}</p></div>
          <span className="ao-arrow"><MaterialIcons name="arrow-forward" size={19}/></span>
        </Link>)}
      </div>
    </div>
  </div>;
}
