import logo from "../../assets/images/malikse-logo.png";
import house from "../../assets/properties/duplex_house.jpg";
import plot from "../../assets/saved_plot_land.jpg";

export function BrowseScreen() {
  return (
    <>
      {" "}
      <div className="ah">
        <span className="lg">
          <img src={logo} alt="" />
          MalikSe
        </span>
        <span className="chip">0% Brokerage</span>
      </div>
      <div className="sr">
        <svg viewBox="0 0 24 24">
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-3.5-3.5" />
        </svg>
        Search Patna, Bihta, Danapur…
      </div>
      <div className="fc">
        <span>All</span>
        <span>Plots</span>
        <span>Flats</span>
        <span>Villas</span>
      </div>
      <div className="cd">
        <div className="im">
          <img src={house} alt="" />
          <span className="vb">
            <svg viewBox="0 0 24 24">
              <polyline points="5 12 10 17 19 7" />
            </svg>
            Verified
          </span>
          <span className="hr">
            <svg viewBox="0 0 24 24">
              <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8z" />
            </svg>
          </span>
        </div>
        <div className="bd">
          <b>
            ₹78.5 Lakh<small>1,850 sq ft</small>
          </b>
          <p>Patna · Bailey Road · Direct owner</p>
        </div>
      </div>
      <div className="nl">
        Near you<small>See all</small>
      </div>
      <div className="mn">
        <i
          style={{
            backgroundImage: "url(" + plot + ")",
            backgroundSize: "cover",
            backgroundPosition: "center",
          }}
        />
        <span>
          Verified plot · Bihta<small>₹32 Lakh · Advisor checked</small>
        </span>
        <em>2.4 km</em>
      </div>{" "}
    </>
  );
}

export function ChatScreen() {
  return (
    <>
      {" "}
      <div className="ch">
        <i>R</i>
        <div>
          <b>
            Rahul · Owner{" "}
            <svg
              viewBox="0 0 24 24"
              style={{
                width: "12px",
                height: "12px",
                color: "var(--ok)",
                strokeWidth: "3",
              }}
            >
              <polyline points="5 12 10 17 19 7" />
            </svg>
          </b>
          <small>Online</small>
        </div>
      </div>
      <div className="msg">
        <div className="pc">
          <i
            style={{
              backgroundImage: "url(" + house + ")",
              backgroundSize: "cover",
              backgroundPosition: "center",
            }}
          />
          <span>
            3 BHK House · Patna<small>₹78.5 Lakh</small>
          </span>
        </div>
        <div className="bb o">
          Hi! Is the property still available?<small>10:02</small>
        </div>
        <div className="bb m">
          Yes. Can we do a site visit tomorrow?<small>10:04</small>
        </div>
        <div className="bb o">
          Sure, 11 am works. Sharing the location.<small>10:05</small>
        </div>
      </div>
      <div className="qk">
        <span>Confirm 11 am</span>
        <span>Ask price</span>
        <span>Share docs</span>
      </div>
      <div className="ib">
        Type a message…
        <i>
          <svg viewBox="0 0 24 24">
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </i>
      </div>{" "}
    </>
  );
}

export function VerifyScreen() {
  return (
    <>
      {" "}
      <div className="vt">
        <h6>Verification status</h6>
        <p>3 BHK House · Bailey Road, Patna</p>
        <div className="pr">
          <div className="rg">
            <svg viewBox="0 0 62 62">
              <circle
                cx="31"
                cy="31"
                r="26"
                fill="none"
                stroke="rgba(255,255,255,.18)"
              />
              <circle
                cx="31"
                cy="31"
                r="26"
                fill="none"
                stroke="#FCC61C"
                strokeLinecap="round"
                strokeDasharray="163.4"
                strokeDashoffset="32.7"
              />
            </svg>
            <b>80%</b>
          </div>
          <div>
            <small>Verification progress</small>
            <strong>4 of 5 checks done</strong>
          </div>
        </div>
        <div className="st">
          <i>
            <svg viewBox="0 0 24 24">
              <polyline points="5 12 10 17 19 7" />
            </svg>
          </i>
          Identity verified<small>Done</small>
        </div>
        <div className="st">
          <i>
            <svg viewBox="0 0 24 24">
              <polyline points="5 12 10 17 19 7" />
            </svg>
          </i>
          Documents checked<small>Done</small>
        </div>
        <div className="st">
          <i>
            <svg viewBox="0 0 24 24">
              <polyline points="5 12 10 17 19 7" />
            </svg>
          </i>
          Site visited<small>Done</small>
        </div>
        <div className="st w">
          <i>
            <svg viewBox="0 0 24 24">
              <circle cx="12" cy="12" r="3" fill="currentColor" />
            </svg>
          </i>
          Lawyer review<small>In progress</small>
        </div>
        <div className="st p">
          <i>
            <svg viewBox="0 0 24 24">
              <path d="M6 12h12" />
            </svg>
          </i>
          Fully verified<small>Pending</small>
        </div>
      </div>{" "}
    </>
  );
}

export function AlertsScreen() {
  return (
    <>
      {" "}
      <div className="ah">
        <span className="lg" style={{ fontSize: "16px" }}>
          Alerts
        </span>
        <span className="chip">3 new</span>
      </div>
      <div className="al">
        <i className="y">
          <svg viewBox="0 0 24 24">
            <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8z" />
          </svg>
        </i>
        <div>
          <b>Price drop on a saved plot</b>
          <small>Bihta · ₹32 Lakh → ₹30.5 Lakh</small>
        </div>
        <em>2m</em>
      </div>
      <div className="al">
        <i className="g">
          <svg viewBox="0 0 24 24">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
            <polyline points="9 12 11 14 15 10" />
          </svg>
        </i>
        <div>
          <b>Lawyer review completed</b>
          <small>3 BHK House · Patna</small>
        </div>
        <em>1h</em>
      </div>
      <div className="al">
        <i className="n">
          <svg viewBox="0 0 24 24">
            <path d="M21 11.5a8.4 8.4 0 0 1-12.4 7.5L3 21l1.9-5.7A8.5 8.5 0 1 1 21 11.5z" />
          </svg>
        </i>
        <div>
          <b>Rahul replied</b>
          <small>“Sharing the location now.”</small>
        </div>
        <em>3h</em>
      </div>
      <div className="al r">
        <i>
          <svg viewBox="0 0 24 24">
            <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0" />
          </svg>
        </i>
        <div>
          <b>New match for you</b>
          <small>3 BHK · Danapur · ₹45 Lakh</small>
        </div>
        <em>1d</em>
      </div>
      <div className="al r">
        <i>
          <svg viewBox="0 0 24 24">
            <rect x="3" y="4" width="18" height="17" rx="3" />
            <path d="M3 10h18M8 2v4M16 2v4" />
          </svg>
        </i>
        <div>
          <b>Site visit reminder</b>
          <small>Tomorrow · 11:00 am</small>
        </div>
        <em>1d</em>
      </div>{" "}
    </>
  );
}
