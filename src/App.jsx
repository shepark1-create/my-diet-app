import React, { useState, useEffect, useCallback } from 'react';
import { 
  ChefHat, ClipboardList, AlertCircle, Utensils, 
  Search, Loader2, Heart, History, Home, 
  Trash2, Info, Star, Sparkles, BookOpen, RefreshCw
} from 'lucide-react';
import { initializeApp } from 'firebase/app';
import { 
  getFirestore, collection, doc, setDoc, 
  onSnapshot, deleteDoc, getDoc
} from 'firebase/firestore';
import { 
  getAuth, signInAnonymously, onAuthStateChanged, signInWithCustomToken 
} from 'firebase/auth';

/**
 * [사용자 설정 정보]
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

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const appId = typeof __app_id !== 'undefined' ? __app_id : 'dietary-manager-v1';

const App = () => {
  const [activeTab, setActiveTab] = useState('search');
  const [ingredients, setIngredients] = useState('');
  const [recipes, setRecipes] = useState(null);
  const [savedRecipes, setSavedRecipes] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [user, setUser] = useState(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);

  // 디자인 엔진 주입 (Tailwind) - 브라우저 캐시 문제를 방지하기 위해 더 확실하게 주입합니다.
  useEffect(() => {
    const injectTailwind = () => {
      if (!document.getElementById('tailwind-cdn')) {
        const script = document.createElement('script');
        script.id = 'tailwind-cdn';
        script.src = "https://cdn.tailwindcss.com";
        document.head.appendChild(script);
      }
    };
    injectTailwind();
  }, []);

  // Firebase 인증 (Rule 3 준수 및 토큰 불일치 대응)
  useEffect(() => {
    const initAuth = async () => {
      try {
        if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
          try {
            await signInWithCustomToken(auth, __initial_auth_token);
          } catch (tokenErr) {
            console.warn("Custom token failed, falling back to anonymous auth:", tokenErr);
            await signInAnonymously(auth);
          }
        } else {
          await signInAnonymously(auth);
        }
      } catch (err) {
        console.error("Critical Auth Error:", err);
        setError("인증 서비스에 접속할 수 없습니다. 잠시 후 다시 시도해 주세요.");
      } finally {
        setIsAuthLoading(false);
      }
    };

    initAuth();
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
    });
    return () => unsubscribe();
  }, []);

  // 실시간 데이터 동기화
  useEffect(() => {
    if (!user) return;
    const recipesRef = collection(db, 'artifacts', appId, 'users', user.uid, 'saved_recipes');
    const unsubscribe = onSnapshot(recipesRef, 
      (snapshot) => {
        const docs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        const sortedDocs = docs.sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
        setSavedRecipes(sortedDocs);
      },
      (err) => {
        console.error("Firestore Sync Error:", err);
      }
    );
    return () => unsubscribe();
  }, [user]);

  // AI API 호출 (지수 백오프)
  const fetchWithRetry = async (url, options, retries = 3, delay = 1000) => {
    for (let i = 0; i < retries; i++) {
      try {
        const response = await fetch(url, options);
        const data = await response.json();
        if (response.ok) return data;
        
        if (response.status === 429 || response.status >= 500) {
          await new Promise(r => setTimeout(r, delay));
          delay *= 2;
          continue;
        }
        throw new Error(data.error?.message || "API 오류");
      } catch (err) {
        if (i === retries - 1) throw err;
        await new Promise(r => setTimeout(r, delay));
        delay *= 2;
      }
    }
  };

  const fetchRecipes = async () => {
    if (!ingredients.trim() || !user) return;
    setLoading(true);
    setError(null);
    setRecipes(null);

    const systemPrompt = `위전절제 및 복막암 환자를 위한 전문 영양사입니다. 
    부드러운 질감, 고단백, 저당질, 저잔사식 원칙의 레시피 3개를 JSON으로 한국어로 답변하세요.
    {"recommendations": [{"title": "", "reason": "", "ingredients": [], "steps": [], "tips": ""}]}`;

    try {
      const data = await fetchWithRetry(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-09-2025:generateContent?key=${GEMINI_API_KEY}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: `사용 가능 재료: ${ingredients}` }] }],
            systemInstruction: { parts: [{ text: systemPrompt }] },
            generationConfig: { responseMimeType: "application/json", temperature: 0.7 }
          })
        }
      );

      const resultText = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!resultText) throw new Error("AI 응답을 받지 못했습니다.");
      
      const result = JSON.parse(resultText);
      setRecipes(result.recommendations);
    } catch (err) {
      console.error("Fetch Error:", err);
      setError("레시피 생성 중 오류가 발생했습니다. 재료를 더 구체적으로 적어보세요.");
    } finally {
      setLoading(false);
    }
  };

  const saveRecipe = async (recipe) => {
    if (!user) return;
    try {
      const recipeId = btoa(encodeURIComponent(recipe.title)).replace(/=/g, '').slice(0, 15);
      const docRef = doc(db, 'artifacts', appId, 'users', user.uid, 'saved_recipes', recipeId);
      await setDoc(docRef, { ...recipe, savedAt: Date.now() });
    } catch (err) {
      setError("저장 실패: " + err.message);
    }
  };

  const deleteRecipe = async (id) => {
    if (!user) return;
    await deleteDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'saved_recipes', id));
  };

  const isSaved = (title) => savedRecipes.some(r => r.title === title);

  if (isAuthLoading) {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center gap-4">
        <Loader2 className="animate-spin text-emerald-600" size={48} />
        <p className="text-slate-500 font-medium">환영합니다! 정보를 불러오는 중입니다...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] font-sans text-slate-900 antialiased selection:bg-emerald-100">
      <header className="sticky top-0 z-40 bg-white/80 backdrop-blur-md border-b border-slate-100 px-6 py-4 shadow-sm">
        <div className="max-w-xl mx-auto flex justify-between items-center">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-emerald-600 rounded-xl flex items-center justify-center shadow-lg shadow-emerald-200">
              <ChefHat className="text-white" size={24} />
            </div>
            <div className="text-left">
              <h1 className="text-lg font-black text-slate-800 leading-tight">위 건강 매니저</h1>
              <p className="text-[10px] text-emerald-600 font-bold uppercase tracking-widest flex items-center gap-1">
                <Sparkles size={10} fill="currentColor" /> AI Personal Care
              </p>
            </div>
          </div>
          <button onClick={() => setActiveTab('info')} className="w-10 h-10 flex items-center justify-center rounded-xl hover:bg-slate-100 transition-colors">
            <Info size={22} className="text-slate-400" />
          </button>
        </div>
      </header>

      <main className="max-w-xl mx-auto p-6 pb-32 space-y-6">
        <div className="flex bg-white p-1 rounded-2xl shadow-sm border border-slate-100">
          <button onClick={() => setActiveTab('search')} className={`flex-1 py-3 rounded-xl text-sm font-bold transition-all ${activeTab === 'search' ? 'bg-slate-900 text-white shadow-lg' : 'text-slate-400'}`}>식단 검색</button>
          <button onClick={() => setActiveTab('favorites')} className={`flex-1 py-3 rounded-xl text-sm font-bold transition-all ${activeTab === 'favorites' ? 'bg-slate-900 text-white shadow-lg' : 'text-slate-400'}`}>저장 기록 ({savedRecipes.length})</button>
        </div>

        {activeTab === 'search' && (
          <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <div className="bg-white rounded-[32px] p-8 shadow-sm border border-slate-100 text-left">
              <h2 className="text-xl font-bold text-slate-800 mb-6 leading-tight text-left">오늘 냉장고에<br/>어떤 재료가 있나요?</h2>
              <div className="space-y-4">
                <div className="relative">
                  <input 
                    type="text" 
                    placeholder="예: 두부, 계란, 흰살생선..."
                    className="w-full pl-6 pr-14 py-4 bg-slate-50 border-2 border-transparent rounded-2xl outline-none focus:border-emerald-500 focus:bg-white transition-all font-medium text-base text-left"
                    value={ingredients}
                    onChange={(e) => setIngredients(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && fetchRecipes()}
                  />
                  <div className="absolute right-4 top-1/2 -translate-y-1/2 w-10 h-10 bg-emerald-600 rounded-full flex items-center justify-center shadow-md">
                    <Search size={18} className="text-white" />
                  </div>
                </div>
                <button onClick={fetchRecipes} disabled={loading || !user} className="w-full py-4 bg-emerald-600 text-white font-bold rounded-2xl shadow-lg shadow-emerald-200 active:scale-95 disabled:opacity-50 transition-all">
                  {loading ? (
                    <div className="flex items-center justify-center gap-2">
                      <Loader2 className="animate-spin" size={18} />
                      <span>분석 중...</span>
                    </div>
                  ) : '맞춤 식단표 만들기'}
                </button>
              </div>
            </div>

            {error && (
              <div className="p-5 bg-rose-50 text-rose-600 rounded-3xl text-sm font-bold border border-rose-100 text-left flex gap-3 items-start animate-in bounce-in">
                <AlertCircle size={20} className="shrink-0 mt-0.5" />
                <div className="flex flex-col gap-1 text-left">
                  <span>알림</span>
                  <span className="font-normal opacity-80 text-xs">{error}</span>
                </div>
              </div>
            )}

            {recipes?.map((recipe, idx) => (
              <RecipeCard key={idx} recipe={recipe} onSave={() => saveRecipe(recipe)} isSaved={isSaved(recipe.title)} />
            ))}
          </div>
        )}

        {activeTab === 'favorites' && (
          <div className="space-y-6 animate-in fade-in duration-500 text-left">
            <h2 className="text-lg font-bold text-slate-800 px-2 text-left">나의 저장 기록</h2>
            {savedRecipes.length === 0 ? (
              <div className="text-center py-32 bg-white rounded-[40px] border border-slate-100 text-slate-400 font-medium text-center">아직 저장된 식단이 없습니다.</div>
            ) : (
              savedRecipes.map((recipe) => (
                <RecipeCard key={recipe.id} recipe={recipe} onDelete={() => deleteRecipe(recipe.id)} isSaved={true} isFavoriteTab={true} />
              ))
            )}
          </div>
        )}

        {activeTab === 'info' && (
          <div className="bg-slate-900 text-white rounded-[40px] p-10 space-y-8 text-left shadow-2xl animate-in slide-in-from-bottom-4 duration-500 relative overflow-hidden text-left">
            <h3 className="text-2xl font-black flex items-center gap-3 text-left"><Star className="text-amber-400 fill-amber-400" size={28} /> 환자 식사 원칙</h3>
            <div className="space-y-8 text-left relative z-10">
              <InfoBox title="덤핑 증후군 방지" desc="식사 도중 국물은 피하고, 물은 식사 1시간 후에 드세요." />
              <InfoBox title="철저한 저당질" desc="설탕이나 단순 당류는 저혈당 쇼크를 유발할 수 있습니다." />
              <InfoBox title="부드러운 저잔사식" desc="질긴 섬유질은 피하고 모든 재료는 부드럽게 조리하세요." />
              <InfoBox title="입에서 죽 만들기" desc="최소 30번 이상 씹어서 입안에서 죽을 만들어 삼키세요." />
            </div>
            <button onClick={() => setActiveTab('search')} className="w-full py-5 bg-white/10 hover:bg-white/20 rounded-3xl font-bold transition-colors">홈으로 돌아가기</button>
          </div>
        )}
      </main>

      <nav className="fixed bottom-8 left-1/2 -translate-x-1/2 w-[90%] max-w-sm bg-white/90 backdrop-blur-xl border border-slate-200 p-2 rounded-full shadow-[0_20px_50px_rgba(0,0,0,0.15)] flex justify-around items-center z-50">
        <NavButton active={activeTab === 'search'} onClick={() => setActiveTab('search')} icon={<Home size={22}/>} />
        <NavButton active={activeTab === 'favorites'} onClick={() => setActiveTab('favorites')} icon={<History size={22}/>} />
        <NavButton active={activeTab === 'info'} onClick={() => setActiveTab('info')} icon={<BookOpen size={22}/>} />
      </nav>
    </div>
  );
};

const RecipeCard = ({ recipe, onSave, onDelete, isSaved, isFavoriteTab }) => (
  <div className="bg-white rounded-[32px] p-8 shadow-sm border border-slate-50 transition-all hover:border-emerald-100 hover:shadow-xl hover:shadow-emerald-500/5 text-left group">
    <div className="flex justify-between items-start mb-6 text-left">
      <div className="space-y-1 text-left">
        <h3 className="text-xl font-black text-slate-800 leading-tight pr-4 text-left group-hover:text-emerald-700 transition-colors">{recipe.title}</h3>
        <p className="text-[10px] text-emerald-600 font-bold uppercase tracking-widest flex items-center gap-1 text-left">
          <Sparkles size={10} fill="currentColor" /> Diet Specialist Approved
        </p>
      </div>
      <button onClick={isFavoriteTab ? onDelete : onSave} className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-all ${isSaved ? 'bg-rose-50 text-rose-500 shadow-inner' : 'bg-slate-50 text-slate-300 hover:bg-slate-100'}`}>
        {isFavoriteTab ? <Trash2 size={24} /> : <Heart size={24} fill={isSaved ? "currentColor" : "none"} />}
      </button>
    </div>
    <div className="p-4 bg-emerald-50/50 rounded-2xl text-[13px] text-emerald-800 font-bold mb-8 text-left border border-emerald-100/50 leading-relaxed text-left">
      💡 {recipe.reason}
    </div>
    <div className="space-y-8 text-left">
      <div>
        <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4 text-left border-l-2 border-emerald-500 pl-2 text-left">필요 재료</p>
        <div className="flex flex-wrap gap-2 text-left">
          {recipe.ingredients.map((ing, i) => (
            <span key={i} className="px-4 py-2 bg-slate-50 border border-slate-100 text-slate-600 rounded-xl text-xs font-bold text-left hover:bg-white transition-colors text-left">{ing}</span>
          ))}
        </div>
      </div>
      <div className="text-left">
        <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4 text-left border-l-2 border-emerald-500 pl-2 text-left">조리 가이드</p>
        <div className="space-y-4 text-left">
          {recipe.steps.map((step, i) => (
            <div key={i} className="flex gap-4 text-left">
              <span className="w-6 h-6 rounded-lg bg-slate-900 text-white text-[10px] font-black flex items-center justify-center shrink-0 mt-0.5 text-center">{i+1}</span>
              <p className="text-[13px] text-slate-600 font-medium leading-relaxed text-left">{step}</p>
            </div>
          ))}
        </div>
      </div>
      <div className="pt-6 border-t border-dashed border-slate-100 flex gap-3 text-left items-start text-left">
        <div className="w-10 h-10 bg-amber-50 rounded-xl flex items-center justify-center shrink-0">
          <Star className="text-amber-500 fill-amber-500" size={18} />
        </div>
        <div className="text-left">
          <p className="text-[10px] font-black text-amber-600 uppercase tracking-widest mb-1 text-left">식사 팁</p>
          <p className="text-xs text-slate-500 italic font-medium text-left leading-relaxed text-left">{recipe.tips}</p>
        </div>
      </div>
    </div>
  </div>
);

const NavButton = ({ active, onClick, icon }) => (
  <button onClick={onClick} className={`w-14 h-14 rounded-full flex items-center justify-center transition-all duration-300 ${active ? 'bg-slate-900 text-white shadow-xl scale-110' : 'text-slate-300 hover:text-slate-400'}`}>{icon}</button>
);

const InfoBox = ({ title, desc }) => (
  <div className="group border-l-2 border-emerald-500/30 pl-6 py-1 text-left transition-all hover:border-emerald-500 text-left">
    <h4 className="font-bold text-emerald-400 mb-1 text-left group-hover:text-emerald-300 transition-colors text-left">{title}</h4>
    <p className="text-sm text-slate-400 leading-relaxed text-left text-left">{desc}</p>
  </div>
);

export default App;