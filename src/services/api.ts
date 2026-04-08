import { 
  onSnapshot, 
  doc, 
  setDoc, 
  collection, 
  query, 
  orderBy 
} from 'firebase/firestore';
import { AppData, Order, CakeStyle, Customer, Category, GalleryCategory } from '../types';
import { db as dbService } from './db';
import { db as firestore } from '../firebase';

const DEFAULT_DATA: AppData = {
  categories: [],
  products: [],
  settings: {
    whatsapp: '5511999999999',
    slug: 'cakes-kethy'
  },
  orders: [],
  styles: []
};

export const api = {
  async getData(): Promise<AppData> {
    const data = await dbService.getAppData();
    const products = await dbService.getProducts();
    const styles = await dbService.getStyles();
    const orders = await dbService.getOrders();
    const galleryCategories = await dbService.getGalleryCategories();
    const merged = { ...(data || DEFAULT_DATA), products, styles, orders };
    return {
      ...merged,
      categories: merged.categories || [],
      settings: {
        ...(merged.settings || DEFAULT_DATA.settings),
        galleryCategories: galleryCategories
      }
    };
  },

  async login(password: string): Promise<{ token: string }> {
    const data = await this.getData();
    if (password === (data.settings.adminPassword || 'admin123')) {
      return { token: 'mock-token-' + Date.now() };
    }
    throw new Error('Senha incorreta');
  },

  async uploadImage(file: File, _token: string): Promise<{ imageUrl: string }> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          let width = img.width;
          let height = img.height;

          // Max dimensions
          const MAX_WIDTH = 800;
          const MAX_HEIGHT = 800;

          if (width > height) {
            if (width > MAX_WIDTH) {
              height *= MAX_WIDTH / width;
              width = MAX_WIDTH;
            }
          } else {
            if (height > MAX_HEIGHT) {
              width *= MAX_HEIGHT / height;
              height = MAX_HEIGHT;
            }
          }

          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx?.drawImage(img, 0, 0, width, height);

          // Compress to JPEG with 0.7 quality
          const dataUrl = canvas.toDataURL('image/jpeg', 0.7);
          resolve({ imageUrl: dataUrl });
        };
        img.onerror = reject;
        img.src = e.target?.result as string;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  },

  async createOrder(order: Omit<Order, 'id' | 'createdAt'>): Promise<Order> {
    const newOrder: Order = {
      ...order,
      id: Math.random().toString(36).substr(2, 9),
      createdAt: new Date().toISOString()
    };
    await dbService.saveOrder(newOrder);
    
    // Save/Update customer
    const customer: Customer = {
      id: order.customerPhone,
      name: order.customerName,
      phone: order.customerPhone,
      email: order.customerEmail,
      birthday: order.customerBirthday,
      address: order.customerAddress,
      number: order.customerNumber,
      zip: order.customerZip,
      city: order.customerCity,
      lastOrderDate: new Date().toISOString()
    };
    await dbService.saveCustomer(customer);

    return newOrder;
  },

  async createProduct(product: any, _token: string) {
    const newProduct = { ...product, id: Math.random().toString(36).substr(2, 9) };
    await dbService.saveProduct(newProduct);
    return newProduct;
  },

  async updateProduct(id: string, product: any, _token: string) {
    const updatedProduct = { ...product, id };
    await dbService.saveProduct(updatedProduct);
    return updatedProduct;
  },

  async deleteProduct(id: string, _token: string) {
    await dbService.deleteProduct(id);
    return { success: true };
  },

  async createCategory(category: any, _token: string) {
    try {
      const data = await this.getData();
      if (!data) throw new Error('Could not fetch app data');
      
      const categories = data.categories || [];
      const maxOrder = categories.length > 0 
        ? categories.reduce((max, c) => Math.max(max, c.order || 0), 0)
        : 0;
      
      const newCategory = { 
        ...category, 
        id: Math.random().toString(36).substr(2, 9),
        order: category.order !== undefined ? Number(category.order) : maxOrder + 1
      };
      
      const updatedCategories = [...categories, newCategory];
      
      // Isolate: only save settings and categories, omit products/orders/styles
      const { products, orders, styles, ...cleanData } = data;
      await dbService.saveAppData({ ...cleanData, categories: updatedCategories } as any);
      return newCategory;
    } catch (error) {
      console.error('Error in createCategory:', error);
      throw error;
    }
  },

  async updateCategory(id: string, category: any, _token: string) {
    const data = await this.getData();
    const categories = (data.categories || []).map(c => c.id === id ? { ...c, ...category } : c);
    const { products, orders, styles, ...cleanData } = data;
    await dbService.saveAppData({ ...cleanData, categories } as any);
    return category;
  },

  async reorderCategories(categories: Category[], _token: string) {
    const data = await this.getData();
    const { products, orders, styles, ...cleanData } = data;
    await dbService.saveAppData({ ...cleanData, categories } as any);
    return categories;
  },

  async deleteCategory(id: string, _token: string) {
    const data = await this.getData();
    const categories = (data.categories || []).filter(c => c.id !== id);
    const { products, orders, styles, ...cleanData } = data;
    await dbService.saveAppData({ ...cleanData, categories } as any);
    return { success: true };
  },

  async updateSettings(settings: any, _token: string) {
    const appData = await dbService.getAppData();
    if (!appData) throw new Error('Could not fetch app data');
    
    // Remove galleryCategories from settings to be saved in appData
    // They are now stored in their own collection
    const { galleryCategories: _, ...settingsToSave } = { ...appData.settings, ...settings };
    
    await dbService.saveAppData({ ...appData, settings: settingsToSave });
    return settingsToSave;
  },

  // Styles methods
  async getStyles(): Promise<CakeStyle[]> {
    return dbService.getStyles();
  },

  async saveStyle(style: Omit<CakeStyle, 'id'>): Promise<CakeStyle> {
    const newStyle = { ...style, id: Math.random().toString(36).substr(2, 9) };
    await dbService.saveStyle(newStyle);
    return newStyle;
  },

  async deleteStyle(id: string) {
    return dbService.deleteStyle(id);
  },

  // Gallery Categories methods
  async getGalleryCategories(): Promise<GalleryCategory[]> {
    return dbService.getGalleryCategories();
  },

  async createGalleryCategory(category: Omit<GalleryCategory, 'id'>, _token: string) {
    const id = Math.random().toString(36).substr(2, 9);
    const newCategory = { ...category, id };
    await dbService.saveGalleryCategory(newCategory);
    return newCategory;
  },

  async updateGalleryCategory(id: string, category: Partial<GalleryCategory>, _token: string) {
    const existing = await dbService.getGalleryCategory(id);
    if (!existing) throw new Error('Gallery category not found');
    const updated = { ...existing, ...category };
    await dbService.saveGalleryCategory(updated);
    return updated;
  },

  async deleteGalleryCategory(id: string, _token: string) {
    return dbService.deleteGalleryCategory(id);
  },

  // Customers methods
  async getCustomers(): Promise<Customer[]> {
    return dbService.getCustomers();
  },

  async deleteCustomer(phone: string) {
    await dbService.deleteCustomer(phone);
    await dbService.deleteOrdersByPhone(phone);
    return { success: true };
  },

  onUpdate(callback: (data: AppData) => void) {
    let currentAppData: any = null;
    let currentProducts: any[] = [];
    let currentStyles: any[] = [];
    let currentOrders: any[] = [];
    let currentGalleryCategories: any[] = [];

    const notify = () => {
      if (currentAppData) {
        callback({
          ...currentAppData,
          products: currentProducts,
          styles: currentStyles,
          orders: currentOrders,
          categories: currentAppData.categories || [],
          settings: {
            ...(currentAppData.settings || DEFAULT_DATA.settings),
            galleryCategories: currentGalleryCategories
          }
        });
      }
    };

    const unsubAppData = onSnapshot(doc(firestore, 'appData', 'main'), (docSnap) => {
      if (docSnap.exists()) {
        currentAppData = docSnap.data();
        notify();
      }
    }, (error) => {
      console.error('Firestore Error in onUpdate (appData):', error);
    });

    const unsubProducts = onSnapshot(collection(firestore, 'products'), (snapshot) => {
      currentProducts = snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }));
      notify();
    }, (error) => {
      console.error('Firestore Error in onUpdate (products):', error);
    });

    const unsubStyles = onSnapshot(collection(firestore, 'styles'), (snapshot) => {
      currentStyles = snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }));
      notify();
    }, (error) => {
      console.error('Firestore Error in onUpdate (styles):', error);
    });

    const unsubOrders = onSnapshot(collection(firestore, 'orders'), (snapshot) => {
      currentOrders = snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }));
      notify();
    }, (error) => {
      console.error('Firestore Error in onUpdate (orders):', error);
    });

    const unsubGallery = onSnapshot(collection(firestore, 'galleryCategories'), (snapshot) => {
      currentGalleryCategories = snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }));
      notify();
    }, (error) => {
      console.error('Firestore Error in onUpdate (gallery):', error);
    });

    return () => {
      unsubAppData();
      unsubProducts();
      unsubStyles();
      unsubOrders();
      unsubGallery();
    };
  },

  onNewOrder(callback: (order: Order) => void) {
    const q = query(collection(firestore, 'orders'), orderBy('createdAt', 'desc'));
    const unsub = onSnapshot(q, (snapshot) => {
      snapshot.docChanges().forEach((change) => {
        if (change.type === "added") {
          callback({ ...change.doc.data(), id: change.doc.id } as Order);
        }
      });
    }, (error) => {
      console.error('Firestore Error in onNewOrder:', error);
    });
    return unsub;
  }
};
