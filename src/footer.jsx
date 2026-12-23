import React from 'react';
import facebook from './image/facebook.svg';
import IG from './image/IG.png';
import tiktok from './image/tiktok.png';
import youtube from './image/youtube.svg';
import gmail from './image/gmail.svg';
import DONATE  from './image/QR_donation.jpg';
import SURVEY from './image/survey.jpg'
import PRIVATE from './image/privacy.jpg'
import DIS from './image/discord.svg'
import reddit from './image/reddit.webp'
const list_of_contact = [
    {
        image : facebook,
        label: "Facebook",
        scr: "https://www.facebook.com/teo.tr.2025/"

    },
    {
        image : youtube,
        label: "YouTube",
        scr: "https://www.youtube.com/@KINGSTON_ROCKY"
    },
    {
        image : tiktok,
        label: "TikTok",
        scr : "https://www.tiktok.com/@edulience"
    },
    {
        image : IG,
        label: "Instagram",
        scr : "https://www.instagram.com/kingston_bussiness/"
    },
    {
        image : reddit,
        label: "Reddit",
        scr :"https://www.reddit.com/r/Edulience/" 
    }
];
let divs_of_contacts = list_of_contact.map((source) => <div key={source.label}><a href={source.scr} target='_blank' rel="noopener noreferrer" aria-label={source.label}><img src={source.image} alt=""/></a></div>)




function Footer(){
    return(
        <>
        <div className='border_footer section_border'/>
        <footer id="footer">
            <div className="contact">
                {divs_of_contacts}
            </div>
            <div className='contact qr'>
            <span>
                <h1>Opinion survey</h1>
                <a className="footer-qr-link" href='https://forms.gle/dfjrofp26qWphvJK7' target='_blank' rel="noopener noreferrer"><img src={SURVEY} alt="Opinion Survey QR code"/></a>
                <a className="footer-direct-link" href='https://forms.gle/dfjrofp26qWphvJK7' target='_blank' rel="noopener noreferrer">Open Opinion Survey</a>
            </span>
            <span>
                <h1>Legal policy</h1>
                <a className="footer-qr-link" href='/privacy-policy.html' target='_blank' rel="noopener noreferrer"><img src={PRIVATE} alt="Legal Policy QR code"/></a>
                <a className="footer-direct-link" href='/privacy-policy.html' target='_blank' rel="noopener noreferrer">Read Legal Policy</a>
            </span>
            </div>           
        </footer>
        </>
    )
}

export default Footer

