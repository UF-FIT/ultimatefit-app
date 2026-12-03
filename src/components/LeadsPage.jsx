import React from 'react';
import {useApp} from '../contexts/AppContext';
import StudioLeads from './StudioLeads';
import '../styles/studio-management.css';

export default function LeadsPage(){
 const {currentUser}=useApp();
 if(currentUser.role!=='admin'&&currentUser.systemRole!=='owner')return <main className="studioManagement"><h1>Leads</h1><p>Esta secção está disponível apenas para administradores do estúdio.</p></main>;
 return <main className="studioManagement leadsPage">
  <header className="studioHeading pilHeading"><div><small>ULTIMATE FIT / ESTÚDIO</small><h1>Leads</h1></div></header>
  <StudioLeads/>
 </main>;
}
