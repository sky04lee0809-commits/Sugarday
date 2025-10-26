import React, { useState, useEffect } from 'react';
import { View, Text, TextInput, Button, StyleSheet, SafeAreaView, ScrollView, Alert, TouchableOpacity, Dimensions } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LineChart } from 'react-native-chart-kit'; 
import foodData from '../../data/fooddata1.json'; 

// -----------------------------------------------------------
// TypeScript 타입 정의
// -----------------------------------------------------------
interface FoodJsonItem {
    "식품코드": string;
    "식품명": string;
    "식품대분류명": string;
    "영양성분 함량 기준량": string;
    "성분명": string;
    "함량": string;
    "단위": string;
    "출처명": string;
    "번호": number;
}

// 검색 결과 목록 및 선택된 항목에 사용될 식품 타입
interface FoodItem { 
    name: string;
    baseSugar: number; // 100g 또는 기준량 당 당류 (g)
}

// 앱에 기록되는 최종 식품 타입
interface FoodRecord { 
    id: number; 
    name: string;
    consumedSugar: number; // 실제 섭취한 당류 (g)
    portion: number; // 섭취량 (g)
}

// F3: 목표 당류 설정 (하루 25g)
const DAILY_SUGAR_GOAL = 25; 
const screenWidth = Dimensions.get("window").width;

// 🚨 chartConfig는 StyleSheet.create 외부의 일반 JavaScript 객체로 정의
const chartConfig = {
    backgroundColor: "#f5f5f5",
    backgroundGradientFrom: "#fff",
    backgroundGradientTo: "#fff",
    decimalPlaces: 1,
    color: (opacity: number = 1) => `rgba(0, 0, 0, ${opacity})`,
    labelColor: (opacity: number = 1) => `rgba(0, 0, 0, ${opacity})`,
    propsForDots: {
        r: "6",
        strokeWidth: "2",
        stroke: "#FF9800"
    },
    paddingRight: 50,
};


export default function SugardayScreen() {
    const [searchText, setSearchText] = useState('');
    const [loading, setLoading] = useState(false);
    
    const [searchResults, setSearchResults] = useState<FoodItem[]>([]); 
    const [selectedFood, setSelectedFood] = useState<FoodItem | null>(null); 
    
    const [recordedFoods, setRecordedFoods] = useState<FoodRecord[]>([]); 
    
    const [error, setError] = useState('');
    
    const [portionSize, setPortionSize] = useState('100'); 
    
    // -----------------------------------------------------------
    // F1: 식품 검색 및 조회 (다중 검색 및 당류 기준값 추출)
    // -----------------------------------------------------------
    const searchFood = async () => {
        if (!searchText) {
            setError('검색어를 입력해주세요.');
            setSearchResults([]);
            setSelectedFood(null);
            return;
        }

        setLoading(true);
        setError('');
        setSearchResults([]); 
        setSelectedFood(null); 
        
        await new Promise(resolve => setTimeout(resolve, 1000)); 

        const matchingItems: FoodItem[] = [];
        const uniqueFoodNames = new Set<string>();

        (foodData as FoodJsonItem[]).forEach(item => {
            if (item["식품명"].toLowerCase().includes(searchText.toLowerCase())) {
                
                if (uniqueFoodNames.has(item["식품명"])) {
                    return;
                }
                
                let baseSugarValue = 0;

                const sugarItem = (foodData as FoodJsonItem[]).find(s => 
                    s["식품명"] === item["식품명"] && s["성분명"] === "당류"
                );
                
                if (sugarItem) {
                    baseSugarValue = parseFloat(parseFloat(sugarItem["함량"]).toFixed(1));
                }

                matchingItems.push({
                    name: item["식품명"],
                    baseSugar: baseSugarValue,
                });
                
                uniqueFoodNames.add(item["식품명"]);
            }
        });

        if (matchingItems.length > 0) {
            setSearchResults(matchingItems);
            setError(''); 
        } else {
            setSearchResults([]);
            setError(`'${searchText}'에 대한 검색 결과가 없습니다.`);
        }
        
        setLoading(false);
    };

    // 🚨 검색 결과 항목 선택 핸들러
    const handleSelectFood = (food: FoodItem) => {
        setSelectedFood(food);
        setPortionSize('100');
        setSearchText(food.name);
        setSearchResults([]);
        setError('');
    };

    // -----------------------------------------------------------
    // F2: 식사 기록 및 AsyncStorage에 저장 (섭취량 반영 로직)
    // -----------------------------------------------------------
    const recordFood = async () => {
        if (!selectedFood) return; 

        const portion = parseFloat(portionSize);
        if (isNaN(portion) || portion <= 0) {
            Alert.alert('오류', '유효한 섭취량(g)을 입력해주세요.');
            return;
        }
        
        // 🚨 섭취량에 따른 실제 당류 계산
        const consumedSugar = selectedFood.baseSugar * (portion / 100);

        try {
            const newRecord: FoodRecord = { 
                id: Date.now(), 
                name: selectedFood.name,
                consumedSugar: parseFloat(consumedSugar.toFixed(1)), 
                portion: portion,
            }; 
            const updatedList = [newRecord, ...recordedFoods]; 

            setRecordedFoods(updatedList); 
            await AsyncStorage.setItem('SUGARDAY_FOODS', JSON.stringify(updatedList));

            Alert.alert('기록 완료', `${selectedFood.name} (${portion}g)이(가) 식단에 기록되었습니다. (당류: ${newRecord.consumedSugar.toFixed(1)}g)`);
            
            // 상태 초기화
            setSelectedFood(null); 
            setSearchText('');
            setPortionSize('100');
            
        } catch (e) {
            Alert.alert('오류', '식단 기록에 실패했습니다.');
        }
    };
    
    // -----------------------------------------------------------
    // F2: 앱 시작 시 저장된 목록 불러오기 (useEffect)
    // -----------------------------------------------------------
    useEffect(() => {
        const loadFoods = async () => {
            try {
                const jsonValue = await AsyncStorage.getItem('SUGARDAY_FOODS');
                if (jsonValue != null) {
                    const loadedList: FoodRecord[] = JSON.parse(jsonValue);
                    setRecordedFoods(loadedList);
                }
            } catch(e) {
                console.error('Loading error:', e);
            }
        };
        loadFoods();
    }, []);
    
    // -----------------------------------------------------------
    // F3 계산: 당류 합계 및 시각화 데이터 계산
    // -----------------------------------------------------------
    const totalSugar = recordedFoods.reduce((sum, food) => sum + food.consumedSugar, 0);
    const goalRemaining = Math.max(0, DAILY_SUGAR_GOAL - totalSugar);
    const isGoalExceeded = totalSugar > DAILY_SUGAR_GOAL;
    
    // F2: 기록 삭제 기능
    const deleteFoodRecord = async (id: number) => {
        try {
            const updatedList = recordedFoods.filter(food => food.id !== id);
            setRecordedFoods(updatedList);
            await AsyncStorage.setItem('SUGARDAY_FOODS', JSON.stringify(updatedList));
        } catch (e) {
            Alert.alert('오류', '기록 삭제에 실패했습니다.');
        }
    };


    return (
        <SafeAreaView style={styles.container}>
            <ScrollView contentContainerStyle={styles.scrollContent}>
                
                <Text style={styles.title}>Sugarday: 저당 식단 도우미</Text>
                
                {/* ----------------- F3: 시각화 헤더 ----------------- */}
                <View style={styles.summaryBox}>
                    <Text style={styles.summaryText}>현재 총 당류: {totalSugar.toFixed(1)}g</Text>
                    <Text style={[styles.summaryText, isGoalExceeded && styles.exceededText]}>
                        {isGoalExceeded 
                            ? `⚠️ 목표 초과 (+${(totalSugar - DAILY_SUGAR_GOAL).toFixed(1)}g)` 
                            : `✅ 남은 목표 당류: ${goalRemaining.toFixed(1)}g`}
                    </Text>
                </View>
                
                {/* F3: 차트 표시 */}
                <View style={styles.chartWrapper}>
                    <LineChart
                        data={{
                            labels: ["목표 당류 (g)", "현재 섭취 (g)"],
                            datasets: [{
                                data: [DAILY_SUGAR_GOAL, totalSugar],
                                color: (opacity = 1) => isGoalExceeded ? `rgba(244, 67, 54, ${opacity})` : `rgba(76, 175, 80, ${opacity})`,
                            }]
                        }}
                        width={screenWidth * 0.9} 
                        height={200}
                        chartConfig={chartConfig} // 🚨 외부 객체 사용
                        bezier 
                    />
                </View>

                {/* ----------------- F1: 검색 영역 ----------------- */}
                <Text style={styles.sectionTitle}>식품 검색</Text>
                <View style={styles.searchContainer}>
                    <TextInput
                        style={styles.input}
                        placeholder="식품 이름 검색"
                        onChangeText={setSearchText}
                        value={searchText}
                    />
                    <Button 
                        title={loading ? "검색 중..." : "검색"} 
                        onPress={searchFood} 
                        disabled={loading} 
                        color="#4CAF50" 
                    />
                </View>
                {error && <Text style={styles.errorText}>{error}</Text>}
                
                {/* 🚨 다중 검색 결과 목록 표시 */}
                {searchResults.length > 0 && (
                    <View style={styles.searchResultsList}>
                        <Text style={styles.listTitle}>검색 결과 ({searchResults.length}개):</Text>
                        {searchResults.map((food, index) => (
                            <TouchableOpacity 
                                key={index} 
                                style={styles.searchItem}
                                onPress={() => handleSelectFood(food)} 
                            >
                                <Text style={styles.itemName}>{food.name}</Text>
                                <Text style={styles.itemSugar}>기준 당류: {food.baseSugar.toFixed(1)}g</Text>
                            </TouchableOpacity>
                        ))}
                    </View>
                )}

                {/* 🚨 선택된 결과 표시 및 섭취량 입력 */}
                {selectedFood && (
                    <View style={styles.resultContainer}>
                        <Text style={styles.resultName}>{selectedFood.name}</Text>
                        <Text style={styles.resultDetail}>
                            기준 당류 (100g당): {selectedFood.baseSugar.toFixed(1)} g
                        </Text>
                        
                        {/* 섭취량 입력 UI */}
                        <View style={styles.portionInputContainer}>
                            <TextInput
                                style={styles.portionInput}
                                placeholder="섭취량 (g)"
                                keyboardType="numeric"
                                onChangeText={setPortionSize}
                                value={portionSize}
                            />
                            <Text style={styles.portionUnit}>g 섭취</Text>
                        </View>

                        <Button 
                            title={`식단에 기록하기 (예상 당류: ${(selectedFood.baseSugar * (parseFloat(portionSize) / 100)).toFixed(1)}g)`} 
                            onPress={recordFood} 
                            color="#FF9800"
                        />
                    </View>
                )}

                {/* ----------------- F2: 기록된 목록 ----------------- */}
                <Text style={styles.sectionTitle}>기록된 식단</Text>
                {recordedFoods.length === 0 ? (
                    <Text style={styles.noRecordText}>오늘의 식단을 기록해 보세요.</Text>
                ) : (
                    recordedFoods.map((food) => (
                        <View key={food.id} style={styles.recordItem}>
                            <View style={styles.recordTextContainer}>
                                <Text style={styles.recordName}>{food.name} ({food.portion.toFixed(0)}g)</Text>
                                <Text style={styles.recordStats}>섭취 당류: {food.consumedSugar.toFixed(1)}g</Text> 
                            </View>
                            <TouchableOpacity onPress={() => deleteFoodRecord(food.id)}>
                                <Text style={styles.deleteButton}>❌</Text>
                            </TouchableOpacity>
                        </View>
                    ))
                )}
                
            </ScrollView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#f5f5f5', },
    scrollContent: { padding: 20 },
    
    title: { 
        fontSize: 28, 
        fontWeight: 'bold', 
        marginBottom: 25, 
        textAlign: 'center', 
        color: '#388E3C' 
    },
    
    // F3 시각화 스타일
    summaryBox: { 
        backgroundColor: '#fff', 
        padding: 15, 
        borderRadius: 10, 
        marginBottom: 15, 
        alignItems: 'center', 
        borderWidth: 1, 
        borderColor: '#ccc',
    },
    summaryText: { fontSize: 18, fontWeight: 'bold', color: '#333', marginBottom: 5 },
    exceededText: { color: '#F44336' },
    chartWrapper: { alignItems: 'center', marginBottom: 20 },
    // 🚨 chartConfig 스타일 제거됨 (외부 객체로 분리)
    
    // F1 검색 스타일
    sectionTitle: { fontSize: 20, fontWeight: 'bold', marginTop: 20, marginBottom: 10, color: '#333' },
    searchContainer: { 
        flexDirection: 'row', 
        marginBottom: 20, 
        padding: 5, 
        alignItems: 'center',
    },
    input: { 
        flex: 1, 
        borderWidth: 1, 
        borderColor: '#ccc', 
        padding: 10, 
        marginRight: 10, 
        borderRadius: 5, 
        backgroundColor: '#fff' 
    },
    errorText: { color: 'red', marginTop: 10, textAlign: 'center', fontSize: 14 },
    
    // 🚨 다중 검색 결과 목록 스타일
    searchResultsList: {
        marginTop: -10, 
        backgroundColor: '#fff',
        borderRadius: 10,
        borderWidth: 1,
        borderColor: '#ddd',
        marginBottom: 20,
    },
    listTitle: {
        fontSize: 16,
        fontWeight: 'bold',
        padding: 10,
        borderBottomWidth: 1,
        borderBottomColor: '#eee',
    },
    searchItem: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        padding: 15,
        borderBottomWidth: 1,
        borderBottomColor: '#eee',
    },
    itemName: {
        fontSize: 16,
        fontWeight: '600',
        flex: 1,
    },
    itemSugar: {
        fontSize: 14,
        color: '#777',
    },

    // 선택된 결과 박스 스타일
    resultContainer: { marginTop: 10, padding: 15, backgroundColor: '#fff', borderRadius: 10, borderWidth: 1, borderColor: '#eee' },
    resultName: { fontSize: 18, fontWeight: 'bold', marginBottom: 5 },
    resultDetail: { fontSize: 16, marginBottom: 5, color: '#555' },
    
    // 섭취량 입력 스타일
    portionInputContainer: { flexDirection: 'row', alignItems: 'center', marginBottom: 15, marginTop: 10 },
    portionInput: { flex: 1, borderWidth: 1, borderColor: '#FF9800', padding: 10, marginRight: 10, borderRadius: 5, backgroundColor: '#fff', fontSize: 16 },
    portionUnit: { fontSize: 16, fontWeight: '600', color: '#333' },
    
    // F2 기록 스타일
    recordItem: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#eee', backgroundColor: '#fff', paddingHorizontal: 15, borderRadius: 5, marginBottom: 5 },
    recordTextContainer: { flex: 1 },
    recordName: { fontSize: 16, fontWeight: '600', color: '#333' },
    recordStats: { fontSize: 14, color: '#777' }, 
    noRecordText: { color: '#888', textAlign: 'center', marginTop: 10 },
    deleteButton: { color: '#F44336', fontSize: 18, paddingHorizontal: 5, fontWeight: 'bold' }
});