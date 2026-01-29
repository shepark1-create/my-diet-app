import React, { useState, useEffect } from 'react';
import { 
  ChefHat, ClipboardList, AlertCircle, Utensils, 
  Search, Loader2, Heart, History, Home, 
  Trash2, Info, Star, RefreshCw, ExternalLink,
  ChevronRight, Sparkles, BookOpen
} from 'lucide-react';
import { initializeApp } from 'firebase/app';
import { 
  getFirestore, collection, doc, setDoc, 
  onSnapshot, deleteDoc 
} from 'firebase/firestore';
import { 
  getAuth, signInAnonymously, onAuthStateChanged 
} from 'firebase/auth';

/**
 * [사용자 설정 정보]
 * 제공해주신 키와 설정값을 그대로 유지합니다.
 */
const GEMINI_API_KEY = "AIzaSyDf7flr_KeUIXmQWaUj8FjlBXwc8LBPbxI"; 

const firebaseConfig = {
  apiKey: "AIzaSyAE01wDQTcc7tbk3c_df4TYRyjKhSxSaao",
  authDomain: "my-diet-app-ec291.firebaseapp.com",
  projectId: "my-diet-app-ec291",
  storageBucket: "my-diet-app-ec291.firebasestorage.app",
  messagingSenderId: "898900878263",
  appId: "1:898900878263:web:50140ceeb4ff4a6679be32"
};

// Firebase 초기화
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const customAppId = 'dietary-manager-v1'; 

const App = () => {
  const [activeTab, setActiveTab] = useState('search');
  const [ingredients, setIngredients] = useState('');
  const [recipes, setRecipes] = useState(null);
  const [savedRecipes, setSavedRecipes] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [user, setUser] = useState(null);
  const [authError, setAuthError] = useState(null);

  // 0. 디자인 엔진(Tailwind CDN) 강제 주입 (로컬 환경 디자인 깨짐 해결)
  useEffect(() => {
    if (!document.getElementById('tailwind-cdn')) {
      const script = document.createElement('script');
      script.id = 'tailwind-cdn';
      script.src = "https://cdn.tailwindcss.com";
      document.head.appendChild(script);
    }
  }, []);

  // 1. 익명 로그인 처리
  useEffect(() => {
    const login = async () => {
      try {
        await signInAnonymously(auth);
        setAuthError(null);
      } catch (err) {
        if (err.code === 'auth/configuration-not-found') {
          setAuthError("익명 로그인 기능이 비활성화되어 있습니다.");
        } else {
          setAuthError("인증 서버 연결 실패. 설정을 확인해 주세요.");
        }
      }
    };
    login();

    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
    });
    return () => unsubscribe();
  }, []);

  // 2. 저장된 레시피 실시간 동기화
  useEffect(() => {
    if (!user) return;
    const recipesRef = collection(db, 'artifacts', customAppId, 'users', user.uid, 'saved_recipes');
    const unsubscribe = onSnapshot(recipesRef, (snapshot) => {
      const docs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setSavedRecipes(docs);
    }, (err) => {
      if (err.code === 'permission-denied') {
        setError("데이터베이스 접근 권한이 없습니다.");
      }
    });
    return () => unsubscribe();
  }, [user]);

  // 3. Gemini AI 레시피 요청
  const fetchRecipes = async () => {
    if (!ingredients.trim()) return;
    setLoading(true);
    setError(null);
    setRecipes(null);

    const systemPrompt = `
      당신은 위전절제 및 복막암 환자를 위한 전문 영양사입니다. 
      사용자가 입력한 식재료를 바탕으로 3가지 요리를 추천하세요.
      1. 매우 부드러운 질감
      2. 고단백질 (근손실 방지)
      3. 저당질 (덤핑 증후군 방지)
      4. 저잔사식 (질긴 섬유질 제외)
      반드시 아래 JSON 형식으로 한국어로 응답하세요:
      {"recommendations": [{"title": "", "reason": "", "ingredients": [], "steps": [], "tips": ""}]}
    `;

    try {
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-09-2025:generateContent?key=${GEMINI_API_KEY}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: `식재료: ${ingredients}` }] }],
          systemInstruction: { parts: [{ text: systemPrompt }] },
          generationConfig: { responseMimeType: "application/json" }
        })
      });

      if (!response.ok) throw new Error('AI 요청 실패');
      const data = await response.json();
      const result = JSON.parse(data.candidates[0].content.parts[0].text);
      setRecipes(result.recommendations);
    } catch (err) {
      setError("레시피 생성 중 오류가 발생했습니다.");
    } finally {
      setLoading(false);
    }
  };

  const saveRecipe = async (recipe) => {
    if (!user) return;
    const recipeId = btoa(encodeURIComponent(recipe.title)).replace(/=/g, '').slice(0, 15);
    const docRef = doc(db, 'artifacts', customAppId, 'users', user.uid, 'saved_recipes', recipeId);
    await setDoc(docRef, { ...recipe, savedAt: Date.now() });
  };

  const deleteRecipe = async (id) => {
    if (!user) return;
    const docRef = doc(db, 'artifacts', customAppId, 'users', user.uid, 'saved_recipes', id);
    await deleteDoc(docRef);
  };

  const isSaved = (title) => savedRecipes.some(r => r.title === title);

  if (authError) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center p-8">
        <div className="max-w-md w-full text-center">
          <div className="w-20 h-20 bg-rose-50 rounded-full flex items-center justify-center mx-auto mb-6">
            <AlertCircle className="text-rose-500" size={40} />
          </div>
          <h2 className="text-2xl font-bold text-slate-900 mb-2">연결 설정이 필요합니다</h2>
          <p className="text-slate-500 mb-8">{authError}</p>
          <div className="bg-slate-50 p-6 rounded-3xl text-left text-sm space-y-4 mb-8">
            <p>1. <span className="font-bold text-emerald-600">Firebase Console</span> 접속</p>
            <p>2. Build → Authentication → <span className="font-bold">Sign-in method</span></p>
            <p>3. <span className="font-bold text-emerald-600">익명(Anonymous)</span> 로그인 활성화</p>
          </div>
          <button onClick={() => window.location.reload()} className="w-full py-4 bg-emerald-600 text-white font-bold rounded-2xl shadow-lg shadow-emerald-200 flex items-center justify-center gap-2">
            <RefreshCw size={20} /> 다시 시도
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] font-sans text-slate-900 antialiased selection:bg-emerald-100">
      {/* 고정 상단 헤더 */}
      <header className="sticky top-0 z-40 bg-white/80 backdrop-blur-md border-b border-slate-100 px-6 py-4">
        <div className="max-w-xl mx-auto flex justify-between items-center">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-emerald-600 rounded-xl flex items-center justify-center shadow-lg shadow-emerald-100">
              <ChefHat className="text-white" size={24} />
            </div>
            <div>
              <h1 className="text-lg font-black tracking-tight text-slate-800 text-left">위 건강 매니저</h1>
              <div className="flex items-center gap-1 text-[10px] font-bold text-emerald-600 uppercase tracking-widest">
                <Sparkles size={10} fill="currentColor" /> AI Personal Care
              </div>
            </div>
          </div>
          <button onClick={() => setActiveTab('info')} className="w-10 h-10 flex items-center justify-center rounded-xl hover:bg-slate-100 transition-colors">
            <Info size={22} className="text-slate-400" />
          </button>
        </div>
      </header>

      <main className="max-w-xl mx-auto p-6 pb-32 space-y-8">
        {/* 커스텀 탭 스위처 */}
        <div className="flex bg-white p-1.5 rounded-[22px] shadow-sm border border-slate-100">
          <button 
            onClick={() => setActiveTab('search')}
            className={`flex-1 py-3.5 rounded-[18px] text-sm font-bold transition-all duration-300 ${activeTab === 'search' ? 'bg-slate-900 text-white shadow-lg' : 'text-slate-400'}`}
          >
            식단 검색
          </button>
          <button 
            onClick={() => setActiveTab('favorites')}
            className={`flex-1 py-3.5 rounded-[18px] text-sm font-bold transition-all duration-300 ${activeTab === 'favorites' ? 'bg-slate-900 text-white shadow-lg' : 'text-slate-400'}`}
          >
            저장 기록 ({savedRecipes.length})
          </button>
        </div>

        {/* 검색 탭 */}
        {activeTab === 'search' && (
          <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <div className="bg-white rounded-[32px] p-8 shadow-sm border border-slate-100 relative overflow-hidden group">
              <div className="absolute top-0 right-0 p-8 opacity-5">
                <Utensils size={120} />
              </div>
              <h2 className="text-xl font-bold text-slate-800 mb-6 text-left">오늘 냉장고에<br/>어떤 재료가 있나요?</h2>
              <div className="space-y-4">
                <div className="relative">
                  <input 
                    type="text" 
                    placeholder="예: 두부, 계란, 흰살생선..."
                    className="w-full pl-6 pr-14 py-5 bg-slate-50 border-2 border-transparent rounded-[24px] outline-none focus:border-emerald-500 focus:bg-white transition-all text-base font-medium placeholder:text-slate-300"
                    value={ingredients}
                    onChange={(e) => setIngredients(e.target.value)}
                    onKeyPress={(e) => e.key === 'Enter' && fetchRecipes()}
                  />
                  <div className="absolute right-4 top-1/2 -translate-y-1/2 w-10 h-10 bg-emerald-600 rounded-full flex items-center justify-center shadow-md">
                    <Search size={18} className="text-white" />
                  </div>
                </div>
                <button 
                  onClick={fetchRecipes}
                  disabled={loading || !user}
                  className="w-full py-5 bg-emerald-600 text-white font-bold rounded-[24px] shadow-xl shadow-emerald-100 active:scale-95 transition-all disabled:opacity-40"
                >
                  {loading ? (
                    <div className="flex items-center justify-center gap-3">
                      <Loader2 className="animate-spin" size={20} />
                      <span>최적의 식단을 짜는 중...</span>
                    </div>
                  ) : '환자 맞춤 식단표 만들기'}
                </button>
              </div>
            </div>

            {error && (
              <div className="p-5 bg-rose-50 text-rose-600 rounded-3xl flex items-center gap-3 text-sm font-semibold border border-rose-100 text-left">
                <AlertCircle size={20} className="shrink-0" /> {error}
              </div>
            )}

            {recipes?.map((recipe, idx) => (
              <RecipeCard key={idx} recipe={recipe} onSave={() => saveRecipe(recipe)} isSaved={isSaved(recipe.title)} />
            ))}
          </div>
        )}

        {/* 저장함 탭 */}
        {activeTab === 'favorites' && (
          <div className="space-y-6 animate-in fade-in duration-500">
            <div className="flex items-center justify-between px-2">
              <h2 className="text-xl font-bold text-slate-800 tracking-tight">저장된 식단</h2>
              <span className="text-xs font-bold text-slate-400 bg-slate-100 px-3 py-1 rounded-full uppercase tracking-widest">{savedRecipes.length} Items</span>
            </div>
            {savedRecipes.length === 0 ? (
              <div className="text-center py-32 bg-white rounded-[40px] border-2 border-dashed border-slate-100">
                <div className="w-20 h-20 bg-slate-50 rounded-full flex items-center justify-center mx-auto mb-6">
                  <Heart size={32} className="text-slate-200" />
                </div>
                <p className="text-slate-400 font-bold text-center">아직 저장된 식단이 없네요.</p>
                <button onClick={() => setActiveTab('search')} className="mt-4 text-emerald-600 font-bold text-sm underline underline-offset-4">식단 검색하러 가기</button>
              </div>
            ) : (
              savedRecipes.sort((a,b) => b.savedAt - a.savedAt).map((recipe) => (
                <RecipeCard key={recipe.id} recipe={recipe} onDelete={() => deleteRecipe(recipe.id)} isSaved={true} isFavoriteTab={true} />
              ))
            )}
          </div>
        )}

        {/* 정보 탭 */}
        {activeTab === 'info' && (
          <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <div className="bg-slate-900 text-white rounded-[40px] p-10 relative overflow-hidden shadow-2xl">
              <div className="absolute top-0 right-0 w-40 h-40 bg-emerald-500/20 blur-[80px]" />
              <h3 className="text-2xl font-black mb-8 flex items-center gap-3 text-left">
                <Star className="text-amber-400 fill-amber-400" size={28} /> 식사 4대 원칙
              </h3>
              <div className="space-y-6 text-left">
                <InfoItem title="덤핑 증후군 방지" desc="식사 도중 국물 섭취는 피하고, 물은 식사 1시간 뒤에 드세요." />
                <InfoItem title="철저한 저당질" desc="설탕, 꿀 등 단순 당류는 저혈당 쇼크를 유발할 수 있습니다." />
                <InfoItem title="완벽한 저잔사식" desc="질긴 껍질이나 섬유질이 많은 나물류는 장폐색의 원인이 됩니다." />
                <InfoItem title="입에서 죽 만들기" desc="위장의 역할을 입이 대신해야 합니다. 최소 30번 이상 씹으세요." />
              </div>
            </div>
            <button onClick={() => setActiveTab('search')} className="w-full py-5 bg-white border border-slate-200 text-slate-600 font-bold rounded-3xl flex items-center justify-center gap-2">
              <Home size={18} /> 홈으로 돌아가기
            </button>
          </div>
        )}
      </main>

      {/* 하단 플로팅 바 네비게이션 */}
      <nav className="fixed bottom-8 left-1/2 -translate-x-1/2 w-[90%] max-w-sm z-50">
        <div className="bg-white/90 backdrop-blur-xl border border-white/20 p-2 rounded-full shadow-[0_20px_50px_rgba(0,0,0,0.1)] flex justify-between items-center px-4">
          <NavItem active={activeTab === 'search'} onClick={() => setActiveTab('search')} icon={<Home size={22}/>} />
          <NavItem active={activeTab === 'favorites'} onClick={() => setActiveTab('favorites')} icon={<History size={22}/>} />
          <div className="w-px h-6 bg-slate-100" />
          <NavItem active={activeTab === 'info'} onClick={() => setActiveTab('info')} icon={<BookOpen size={22}/>} />
        </div>
      </nav>
    </div>
  );
};

// --- 컴포넌트: 고급 레시피 카드 ---
const RecipeCard = ({ recipe, onSave, onDelete, isSaved, isFavoriteTab }) => (
  <div className="bg-white rounded-[36px] p-8 shadow-sm border border-slate-50 transition-all hover:shadow-xl hover:shadow-slate-200/50 hover:border-emerald-100 group text-left">
    <div className="flex justify-between items-start mb-4">
      <div className="space-y-1">
        <h3 className="text-xl font-black text-slate-800 leading-tight group-hover:text-emerald-700 transition-colors text-left">{recipe.title}</h3>
        <div className="flex items-center gap-1.5 text-emerald-600 font-bold text-[11px] uppercase tracking-wider">
          <Sparkles size={12} fill="currentColor" /> Diet Specialist Approved
        </div>
      </div>
      <button 
        onClick={isFavoriteTab ? onDelete : onSave} 
        className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-all ${isSaved ? 'bg-rose-50 text-rose-500 shadow-inner' : 'bg-slate-50 text-slate-300 hover:bg-slate-100'}`}
      >
        {isFavoriteTab ? <Trash2 size={22} /> : <Heart size={22} fill={isSaved ? "currentColor" : "none"} />}
      </button>
    </div>
    
    <div className="p-4 bg-emerald-50/50 rounded-2xl border border-emerald-100/30 text-[13px] text-emerald-800 leading-relaxed font-medium mb-8 text-left">
      {recipe.reason}
    </div>

    <div className="space-y-8 text-left">
      <div>
        <div className="flex items-center justify-between mb-4">
          <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-2">
            <div className="w-1.5 h-1.5 bg-emerald-400 rounded-full" /> 재료 리스트
          </h4>
          <span className="text-[10px] font-bold text-slate-300">{recipe.ingredients.length} Items</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {recipe.ingredients.map((ing, i) => (
            <span key={i} className="px-4 py-2 bg-slate-50 border border-slate-100 text-slate-600 rounded-full text-xs font-bold hover:bg-white hover:border-emerald-200 transition-colors">
              {ing}
            </span>
          ))}
        </div>
      </div>

      <div>
        <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4 flex items-center gap-2 text-left">
          <div className="w-1.5 h-1.5 bg-emerald-400 rounded-full" /> 조리 가이드
        </h4>
        <div className="space-y-4">
          {recipe.steps.map((step, i) => (
            <div key={i} className="flex gap-4">
              <div className="w-6 h-6 rounded-lg bg-slate-900 text-white text-[10px] font-black flex items-center justify-center shrink-0">
                {i+1}
              </div>
              <p className="text-sm text-slate-600 font-medium leading-relaxed pt-0.5 text-left">{step}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="pt-6 border-t border-dashed border-slate-100 flex gap-3 text-left">
        <div className="w-10 h-10 bg-amber-50 rounded-xl flex items-center justify-center shrink-0">
          <Star className="text-amber-500 fill-amber-500" size={18} />
        </div>
        <div>
          <span className="text-[10px] font-black text-amber-600 uppercase tracking-widest block mb-1">섭취 주의사항</span>
          <p className="text-xs text-slate-500 font-medium leading-relaxed italic text-left">{recipe.tips}</p>
        </div>
      </div>
    </div>
  </div>
);

// --- 서브 컴포넌트 ---
const NavItem = ({ active, onClick, icon }) => (
  <button 
    onClick={onClick} 
    className={`w-12 h-12 rounded-full flex items-center justify-center transition-all duration-500 ${active ? 'bg-slate-900 text-white shadow-xl scale-110' : 'text-slate-300 hover:text-slate-500'}`}
  >
    {icon}
  </button>
);

const InfoItem = ({ title, desc }) => (
  <div className="group border-l-2 border-emerald-500/30 pl-6 py-2 transition-all hover:border-emerald-500 text-left">
    <h4 className="font-bold text-white mb-1 group-hover:text-emerald-400 transition-colors">{title}</h4>
    <p className="text-sm text-slate-400 leading-relaxed text-left">{desc}</p>
  </div>
);

export default App;