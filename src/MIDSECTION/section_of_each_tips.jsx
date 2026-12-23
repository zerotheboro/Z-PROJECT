
import React, {lazy, Suspense, useState, useEffect} from "react";
import Table from "./TABLE.jsx";
import { get_list_of_tips, loadcustomized_user_list, Customize} from "./info_every_tips.jsx";
import animation_of_each_tip from "./SCROLL_function.jsx";
import NAV from '../HEADER/header.jsx';
import Footer from "../footer.jsx";
import AIRecommendation from "./AIRecomendation.jsx";
import LOGO from "../../public/LOGO.png";
import Premium from "../image/premium.png"
import "./Library.scss" ;
import {
  createCheckoutTransaction,
  openPaddleCheckout
} from "../services/billing";
import { useTrainingAccess } from "../hooks/useTrainingAccess";
import HomeHeadline from "../components/HomeHeadline";
import HomeFeatureShowcase from "../components/HomeFeatureShowcase";
const DevelopmentExperimentEntry = import.meta.env.DEV && !import.meta.env.PROD
  ? lazy(() => import("../components/OwnerExperimentEntry")) : null;



export default function Tips(props) {
/*HEY IF YOU'RE LOOKING ITS MECHANISM U SHOULD LOOK AT 1.info.jsx => 2.section_each_tips => 3.BOTTOM TO UPWARD */
  const [show, setShow] = useState({});

  const [customize_list, setCustomize_list] = useState(loadcustomized_user_list())
  const [billingBusy, setBillingBusy] = useState(false)
  const [billingError, setBillingError] = useState(null)

  const list_of_tips = get_list_of_tips(customize_list, setCustomize_list);

  const trainingAccess = useTrainingAccess()

  useEffect(() => {  
    const section_id = Object.keys(show).find(section => show[section] === true)

    const section = document.getElementById(section_id);    

    if(section){
      section.scrollIntoView({behavior: "smooth"})
    }
  },[show])

 function Renderassets(format, source, alt = "") {

  switch (format) {
    case "video":
      return (
        <div className="tip-media tip-media--video">
          <video controls preload="metadata">
            <source src={source} type="video/mp4" />
            Your browser does not support this video.
          </video>
        </div>
      );

    case "image":
      return (
        <div className="tip-media tip-media--image">
          <img
            src={source}
            alt={alt || "Study strategy illustration"}
            loading="lazy"
          />
        </div>
      );

    case "audio":
      return (
        <div className="tip-audio">
          <span className="tip-audio__label">
            Listen to this strategy
          </span>

          <audio controls preload="none">
            <source src={source} />
            Your browser does not support audio.
          </audio>
        </div>
      );
       case "component":
      return (
        <>{source}</>
      );
    
    
      default:
      return (
          <>{source}<div/><div/></>
      );
  }
}
  
  /*these are props u use in the objects of info.jsx */
const list_of_tips_JSX = list_of_tips.map((each_section) => {
  const isVisible = Boolean(show[each_section.type]);

  return (
    <section
      id={each_section.type} 
      key={each_section.type}
      className={`strategy-collection ${
        isVisible ? "is-visible" : ""
      }`}
      hidden={!isVisible}
    >
      <header className="strategy-collection__header">
        <span className="strategy-collection__eyebrow">
          EDULIENCE SSS COLLECTION
        </span>

        <div className="strategy-collection__introduction">
          {each_section.introduction.eng}
        </div>

        <div className="strategy-collection__count">
          <strong>{each_section.list.length}</strong>

          <span>
            {each_section.list.length === 1
              ? "strategy"
              : "strategies"}
          </span>
        </div>
      </header>

      <div className="strategy-list">
        {each_section.list.map((the_tip, idx) => {
          const title = the_tip.header.eng;
          const paragraph = the_tip.paragraph.eng;

          const hasAudio =
            the_tip.audio !== false &&
            the_tip.audio?.src;

          const hasAsset =
            the_tip.asset &&
            the_tip.asset.format &&
            the_tip.asset.src;

          const hasMoreInfo =
            the_tip.more_info !== false &&
            the_tip.more_info;

          return (
            <article
              className={`strategy-card strategy-card--${the_tip.side}`}
              id={the_tip.header.eng}
              key={`${each_section.type}-${the_tip.header.eng}-${idx}`}
            >
              <div className="strategy-card__number">
                {String(idx + 1).padStart(2, "0")}
              </div>

              <div className="strategy-card__content">
                <div className="strategy-card__heading">
                  <div>
                    <h2>{title}</h2>
                  </div>

                  {the_tip.header.src && (
                    <img
                      className="strategy-card__icon"
                      src={the_tip.header.src}
                      alt=""
                      aria-hidden="true"
                    />
                  )}
                </div>

                {hasAudio &&
                  Renderassets(
                    "audio",
                    the_tip.audio.src,
                    title
                  )}

                <div className="strategy-card__description">
                  {paragraph}
                </div>
              </div>

              {hasAsset && (
                <div className="strategy-card__asset">
                  {Renderassets(
                    the_tip.asset.format,
                    the_tip.asset.src,
                    title
                  )}
                </div>
              )}
              {hasMoreInfo && (
                  <details className="strategy-details">
                    <summary>
                      <span>More information</span>

                      <span
                        className="strategy-details__icon"
                        aria-hidden="true"
                      >
                        +
                      </span>
                    </summary>

                    <div className="strategy-details__content">
                      {the_tip.more_info}
                    </div>
                  </details>
                )}
            </article>
          );
        })}
      </div>

      {each_section.additional_material && (
        <div className="strategy-collection__additional">
          {each_section.additional_material}
        </div>
      )}
    </section>
  );
});

const handleUpgrade = async () => {
  if (billingBusy) return

  if (!trainingAccess.user) {
    setBillingError("Sign in to upgrade to Edulience Premium.")
    return
  }

  setBillingBusy(true)
  setBillingError(null)

  try {
    const transactionId =
      await createCheckoutTransaction(trainingAccess.user)

    await openPaddleCheckout(transactionId, {
      onCompleted: () => {
        setBillingBusy(false)
        trainingAccess.refreshAccess()
      },

      onClosed: () => {
        setBillingBusy(false)
      },

      onError: (message) => {
        setBillingBusy(false)
        setBillingError(message)
      }
    })
  } catch (error) {
    if (import.meta.env.DEV) {
      console.error("Billing request failed", error)
    }
    setBillingError(
      error instanceof Error
        ? error.message
        : "Billing is temporarily unavailable."
    )
    setBillingBusy(false)
  }
}

function handleClickfor1(section_id){
  setShow(prevShow => {

    const NewState = {};

    list_of_tips.forEach((object) => {
      NewState[object.type] = (object.type === section_id)? !prevShow[section_id] : false;
    });
    setTimeout(() => {
      animation_of_each_tip(section_id);
    }, 7)
    return NewState;

  })
}



  return (
    <>
      <NAV/>
      <header>
      <div id="BENEFIT">
        <HomeHeadline mascot={LOGO} />
        <a href="#ways_to_find"><button><h2>Start finding</h2></button></a>
      </div>
      <div class="section_border border_header"></div>
    </header>
      {DevelopmentExperimentEntry && <Suspense fallback={null}>
        <DevelopmentExperimentEntry surface="home" />
      </Suspense>}
      <section
  className="options_of_tips_to_choose"
  id="ways_to_find"
  >
    <HomeFeatureShowcase mascot={LOGO} />


{import.meta.env.VITE_ANDROID_BUILD !== "1" && <section
      className="premium-section"
      id="premium"
      aria-labelledby="premium-title"
    >
      <div className="premium-section__inner">

        <div className="premium-section__heading">
          <span className="premium-section__eyebrow">
            EDULIENCE PREMIUM
          </span>

          <h2 id="premium-title">
            Learn without the limits.
          </h2>

          <p>
            Premium gives you full access to Edulience training
            while expanding how often you can use AI-powered
            learning recommendations.
          </p>
        </div>

        <div className="premium-section__card">

          <div className="premium-section__card-top">

            <div>
                <h3>
                <span className="premium-section__plan-label">
                PREMIUM</span>
                <img src={Premium}/>
                </h3>
            </div>

            <div className="premium-section__price">
              <span className="premium-section__currency">
                $
              </span>

              <span className="premium-section__amount">
                3
              </span>

              <span className="premium-section__period">
                / month
              </span>
            </div>

          </div>

          <div className="premium-section__divider" />

          <ul className="premium-section__features">

            <li>
              <span className="premium-section__check">✓</span>

              <div>
                <strong>Unlimited Test Me, method tests</strong>
                <p>
                  Keep discovering which learning methods work
                  best for you without daily training limits.
                </p>
              </div>
            </li>

            <li>
              <span className="premium-section__check">✓</span>

              <div>
                <strong>10 AI Deep Suggestions every day</strong>
                <p>
                  Get more personalized learning-method
                  recommendations and explanations.
                </p>
              </div>
            </li>

            <li>
              <span className="premium-section__check">✓</span>

              <div>
                <strong>Full Premium training access</strong>
                <p>
                  Train, compare, and explore your learning
                  strategies without Free-plan restrictions.
                </p>
              </div>
            </li>

            <li>
              <span className="premium-section__check">✓</span>

              <div>
                <strong>1 Week free trial</strong>
                <p>
                  Edulience's free trial lets you to test all features
                </p>
              </div>
            </li>

          </ul>

          <button
            type="button"
            className="premium-section__cta"
            onClick={handleUpgrade}
            disabled={billingBusy}
            aria-busy={billingBusy}
          >
            {billingBusy
              ? "Opening checkout..."
              : "Get Edulience Premium"}
          </button>

          {billingError && (
            <p
              className="premium-section__billing-note"
              role="alert"
            >
              {billingError}
            </p>
          )}

          <p className="premium-section__billing-note">
            Cancel anytime. Taxes may vary by location.
          </p>

        </div>

        <p className="premium-section__free-note">
          Not ready for Premium? Edulience still includes a free
          plan so you can start experimenting with your learning
          methods first.
        </p>

      </div>
    </section>}

  </section>
    <Footer/>
    </>
  );
  

}
