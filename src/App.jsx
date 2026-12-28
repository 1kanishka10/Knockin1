import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import RoleSwitcher from './components/RoleSwitcher.jsx'
import CreateOrJoin from './screens/CreateOrJoin.jsx'
import CreateSociety from './screens/CreateSociety.jsx'
import JoinSociety from './screens/JoinSociety.jsx'
import PendingApproval from './screens/PendingApproval.jsx'
import Splash from './screens/Splash.jsx'
import GuardHome from './screens/guard/GuardHome.jsx'
import VisitorProfile from './screens/guard/VisitorProfile.jsx'
import ResidentHome from './screens/resident/ResidentHome.jsx'
import VisitRequest from './screens/resident/VisitRequest.jsx'
import GuardShifts from './screens/secretary/GuardShifts.jsx'
import JoinRequests from './screens/secretary/JoinRequests.jsx'

export default function App() {
  return (
    <BrowserRouter>
      <div className="min-h-dvh flex flex-col justify-between">
        <div className="flex-1">
          <Routes>
            <Route path="/" element={<Splash />} />
            <Route path="/create-or-join" element={<CreateOrJoin />} />
            <Route path="/create-society" element={<CreateSociety />} />
            <Route path="/join-society" element={<JoinSociety />} />
            <Route path="/pending-approval" element={<PendingApproval />} />

            <Route path="/secretary/join-requests" element={<JoinRequests />} />
            <Route path="/secretary/guard-shifts" element={<GuardShifts />} />

            <Route path="/guard" element={<GuardHome />} />
            <Route path="/guard/visitor" element={<VisitorProfile />} />
            <Route path="/guard/visitor/:visitorId" element={<VisitorProfile />} />

            <Route path="/resident" element={<ResidentHome />} />
            <Route path="/resident/visit" element={<VisitRequest />} />
            <Route path="/resident/visit/:visitId" element={<VisitRequest />} />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </div>
        <RoleSwitcher />
      </div>
    </BrowserRouter>
  )
}
